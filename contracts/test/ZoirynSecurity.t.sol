// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";
import {ZoirynCourt} from "../src/ZoirynCourt.sol";
import {MockToken} from "./Zoiryn.t.sol";

/// A token that can refuse transfers to or from an address (as some real tokens do).
contract BlockToken is ERC20 {
    mapping(address => bool) public blocked;
    constructor() ERC20("Zoiryn", "ZOIRYN") {}
    function mint(address to, uint256 a) external { _mint(to, a); }
    function setBlocked(address who, bool b) external { blocked[who] = b; }
    function _update(address from, address to, uint256 value) internal override {
        require(!blocked[from] && !blocked[to], "blocked");
        super._update(from, to, value);
    }
}

/// A token that burns 1% of every transfer.
contract FeeToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}
    function mint(address to, uint256 a) external { _mint(to, a); }
    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            value -= fee;
        }
        super._update(from, to, value);
    }
}

contract Minion {
    function go(ERC20 t, ZoirynCourt c, uint256 amt) external {
        t.approve(address(c), amt);
        c.stake(amt);
    }
    function seal(ZoirynCourt c, uint256 caseId) external {
        c.commitVote(caseId, c.ballotHash(caseId, address(this), true, bytes32("s")));
    }
    function open(ZoirynCourt c, uint256 caseId) external {
        c.revealVote(caseId, true, bytes32("s"));
    }
}

/// Files a claim and seals a hundred ballots in one transaction (the attack from the review).
contract Orchestrator {
    Minion[] public m;
    function setup(ERC20 t, ZoirynCourt c, uint256 n, uint256 each) external {
        for (uint256 i; i < n; i++) {
            Minion x = new Minion();
            t.transfer(address(x), each);
            x.go(t, c, each);
            m.push(x);
        }
    }
    function attack(ERC20 t, ZoirynCourt c, uint256 agentId, uint128 amount) external returns (uint256 id) {
        t.approve(address(c), type(uint256).max);
        id = c.file(agentId, amount, "fake");
        for (uint256 i; i < m.length; i++) m[i].seal(c, id);
    }
    function reveal(ZoirynCourt c, uint256 id) external {
        for (uint256 i; i < m.length; i++) m[i].open(c, id);
    }
    function count() external view returns (uint256) {
        return m.length;
    }
    function minion(uint256 i) external view returns (address) {
        return address(m[i]);
    }
}

/// Regression tests for the findings of the 2026-12-03 review: each attack must now fail.
contract ZoirynSecurityTest is Test {
    ZoirynArchive archive;
    ZoirynBond bond;
    ZoirynLedger ledger;
    ZoirynCourt court;
    BlockToken tok;
    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    address agent = makeAddr("agent");
    address heir = makeAddr("heir");
    address claimant = makeAddr("claimant");
    address clerk = makeAddr("clerk");
    address j1 = makeAddr("j1");
    address j2 = makeAddr("j2");
    address j3 = makeAddr("j3");
    uint256 id;
    uint256 t = 1_800_000_000;

    function _w(uint256 d) internal {
        t += d;
        vm.warp(t);
    }

    function setUp() public {
        vm.warp(t);
        archive = new ZoirynArchive();
        bond = new ZoirynBond(address(archive), owner);
        ledger = new ZoirynLedger(address(archive), owner);
        court = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);
        tok = new BlockToken();
        vm.startPrank(owner);
        bond.setToken(address(tok));
        bond.setCourt(address(court));
        ledger.setCourt(address(court));
        ledger.setClerk(clerk, true);
        court.setToken(address(tok));
        court.setTerms(10 ether, 100 ether, 1000, 1 ether); // deposit 10, floor 100, 10% of stake, min 1
        vm.stopPrank();
        address[6] memory people = [keeper, claimant, j1, j2, j3, agent];
        for (uint256 i; i < people.length; i++) {
            tok.mint(people[i], 100_000 ether);
            vm.startPrank(people[i]);
            tok.approve(address(bond), type(uint256).max);
            tok.approve(address(court), type(uint256).max);
            vm.stopPrank();
        }
        vm.prank(keeper);
        id = archive.birth(agent, heir, 30, "");
        vm.prank(agent);
        archive.confirm(id);
        vm.prank(keeper);
        bond.post(id, 50_000 ether);
        vm.prank(j1);
        court.stake(1_500 ether);
        vm.prank(j2);
        court.stake(1_000 ether);
        vm.prank(j3);
        court.stake(500 ether);
        _w(1);
    }

    function _seal(address j, uint256 c, bool uphold) internal {
        bytes32 h = court.ballotHash(c, j, uphold, bytes32("s"));
        vm.prank(j);
        court.commitVote(c, h);
    }

    function _open(address j, uint256 c, bool uphold) internal {
        vm.prank(j);
        court.revealVote(c, uphold, bytes32("s"));
    }

    // ------------------------------------------------------------ C-1 jury capture

    function test_C1_hundred_sealed_ballots_cannot_crowd_out_honest_jurors() public {
        Orchestrator o = new Orchestrator();
        tok.mint(address(o), 410 ether);
        o.setup(tok, court, 100, 4 ether);
        _w(1);
        uint256 cid = o.attack(tok, court, id, 50_000 ether);

        // there is no seat limit: honest jurors still get in after the hundred
        _seal(j1, cid, false);
        _seal(j2, cid, false);
        _w(3 days);
        o.reveal(court, cid);
        _open(j1, cid, false);
        _open(j2, cid, false);
        _w(2 days);

        uint256 g = gasleft();
        court.rule(cid);
        assertLt(g - gasleft(), 200_000); // ruling does not loop over jurors

        assertEq(uint8(court.caseInfo(cid).status), uint8(ZoirynCourt.Status.Rejected));
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 50_000 ether); // the bond is untouched

        // every attacker ballot loses its tenth
        for (uint256 i; i < o.count(); i++) court.settle(cid, o.minion(i));
        (uint128 s,,,,,) = court.jurors(o.minion(0));
        assertEq(s, 3.6 ether);
        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(cid);
        assertGt(tok.balanceOf(j1), b1);
    }

    function test_C1_keeper_heir_and_agent_cannot_file_against_their_own_agent() public {
        address[3] memory parties = [keeper, heir, agent];
        for (uint256 i; i < 3; i++) {
            vm.prank(parties[i]);
            vm.expectRevert(ZoirynCourt.Interested.selector);
            court.file(id, 50_000 ether, "self");
        }
    }

    function test_C1_one_stake_backs_at_most_ten_open_ballots() public {
        // each sealed ballot sets a tenth of the stake aside, so one stake cannot back unlimited cases
        uint256[11] memory cs;
        for (uint256 i; i < 11; i++) {
            vm.prank(claimant);
            cs[i] = court.file(id, 1 ether, "e");
        }
        for (uint256 i; i < 10; i++) _seal(j3, cs[i], true);
        (,,,, uint128 w) = court.ballots(cs[9], j3);
        assertEq(w, 500 ether); // full weight on every one of them
        bytes32 h = court.ballotHash(cs[10], j3, true, bytes32("s"));
        vm.prank(j3);
        vm.expectRevert(ZoirynCourt.TooManyBallots.selector);
        court.commitVote(cs[10], h);
    }

    // ------------------------------------------------------------ re-review H-1: weight dilution

    function test_H1_spam_cases_do_not_dilute_honest_weight() public {
        // attacker: 600 staked; honest: j1 with 1,500 (j2, j3 stay away)
        address atk = makeAddr("atk");
        address alt = makeAddr("alt");
        tok.mint(atk, 10_000 ether);
        tok.mint(alt, 10_000 ether);
        vm.prank(atk);
        tok.approve(address(court), type(uint256).max);
        vm.prank(alt);
        tok.approve(address(court), type(uint256).max);
        vm.prank(atk);
        court.stake(600 ether);
        _w(1);
        // five cheap claims the honest juror rightly rejects
        for (uint256 i; i < 5; i++) {
            vm.prank(alt);
            uint256 spam = court.file(id, 1, "spam");
            _seal(j1, spam, false);
        }
        vm.prank(alt);
        uint256 big = court.file(id, 50_000 ether, "steal");
        bytes32 h = court.ballotHash(big, atk, true, bytes32("s"));
        vm.prank(atk);
        court.commitVote(big, h);
        _seal(j1, big, false);
        (,,,, uint128 wj) = court.ballots(big, j1);
        assertEq(wj, 1_500 ether); // still full weight
        _w(3 days);
        vm.prank(atk);
        court.revealVote(big, true, bytes32("s"));
        _open(j1, big, false);
        _w(2 days);
        court.rule(big);
        assertEq(uint8(court.caseInfo(big).status), uint8(ZoirynCourt.Status.Rejected));
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 50_000 ether);
    }

    // ------------------------------------------------------------ re-review M-1: friendly claims

    function test_M1_a_friendly_claim_filed_first_only_gets_its_pro_rata_share() public {
        address alt = makeAddr("keeper-alt");
        tok.mint(alt, 1_000 ether);
        vm.prank(alt);
        tok.approve(address(court), type(uint256).max);
        vm.prank(alt);
        uint256 fake = court.file(id, 50_000 ether, "friendly");
        vm.prank(claimant);
        uint256 real = court.file(id, 10_000 ether, "genuine");
        // both upheld (worst case: the jury is fooled on the friendly one)
        _seal(j1, fake, true);
        _seal(j1, real, true);
        _w(3 days);
        _open(j1, fake, true);
        _open(j1, real, true);
        _w(2 days);
        uint256 c0 = tok.balanceOf(claimant);
        court.rule(fake);
        court.rule(real);
        // 50,000 held, 60,000 claimed: the friendly claim gets 5/6, the genuine one 1/6, in either order
        assertApproxEqAbs(court.caseInfo(fake).paid, 41_666.666 ether, 1 ether);
        assertApproxEqAbs(court.caseInfo(real).paid, 8_333.333 ether, 1 ether);
        assertApproxEqAbs(tok.balanceOf(claimant) - c0, 8_333.333 ether + 10 ether, 1 ether);
    }

    function test_M1_changing_keeper_mid_case_does_not_let_the_old_keeper_vote() public {
        vm.prank(keeper);
        court.stake(1_000 ether);
        _w(1);
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        vm.prank(keeper);
        archive.transferKeeper(id, makeAddr("new-keeper"));
        bytes32 h = court.ballotHash(cid, keeper, false, bytes32("s"));
        vm.prank(keeper);
        vm.expectRevert(ZoirynCourt.Interested.selector);
        court.commitVote(cid, h);
    }

    function test_M1_dismissal_fee_goes_to_the_heir_once_the_agent_is_closed() public {
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        _w(31 days);
        archive.declareDeceased(id);
        uint256 h0 = tok.balanceOf(heir);
        court.rule(cid); // nobody voted: dismissed
        assertEq(tok.balanceOf(heir) - h0, 2 ether);
    }

    // ------------------------------------------------------------ re-review L-a, L-b, info

    function test_La_a_pause_cannot_become_permanent() public {
        address guardian = makeAddr("guardian");
        vm.startPrank(owner);
        court.setGuardian(guardian);
        vm.expectRevert(abi.encodeWithSignature("CannotRenounce()"));
        court.renounceOwnership();
        vm.stopPrank();
        vm.prank(guardian);
        court.pause();
        vm.expectRevert(abi.encodeWithSignature("PauseNotExpired()"));
        court.expirePause();
        _w(30 days + 1);
        court.expirePause(); // anyone
        assertFalse(court.paused());
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSignature("GuardianCooldown()"));
        court.pause();
    }

    function test_Lb_a_slash_to_a_blocked_claimant_is_credited_not_lost() public {
        vm.prank(claimant);
        uint256 cid = court.file(id, 5_000 ether, "e");
        _seal(j1, cid, true);
        _w(3 days);
        _open(j1, cid, true);
        _w(2 days);
        tok.setBlocked(claimant, true);
        court.rule(cid);
        assertEq(court.caseInfo(cid).paid, 5_000 ether);
        assertEq(court.credit(claimant), 5_010 ether);
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 45_000 ether);
    }

    function test_info_a_token_with_a_transfer_fee_is_refused() public {
        FeeToken ft = new FeeToken();
        ZoirynCourt c2 = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);
        vm.startPrank(owner);
        c2.setToken(address(ft));
        c2.setTerms(10 ether, 100 ether, 0, 1 ether);
        vm.stopPrank();
        ft.mint(j1, 100 ether);
        vm.prank(j1);
        ft.approve(address(c2), type(uint256).max);
        vm.prank(j1);
        vm.expectRevert(ZoirynCourt.TransferShort.selector);
        c2.stake(100 ether);
    }

    // ------------------------------------------------------------ M-1 free freeze

    function test_M1_an_idle_claim_costs_the_claimant_and_pays_the_keeper() public {
        vm.prank(keeper);
        bond.requestRelease(id, 50_000 ether);
        _w(7 days);
        uint256 c0 = tok.balanceOf(claimant);
        uint256 k0 = tok.balanceOf(keeper);
        for (uint256 k; k < 3; k++) {
            vm.prank(claimant);
            uint256 cid = court.file(id, 1, "grief");
            _w(5 days);
            court.rule(cid);
        }
        assertEq(c0 - tok.balanceOf(claimant), 6 ether); // 2 per cycle
        assertEq(tok.balanceOf(keeper) - k0, 6 ether);
        vm.prank(keeper);
        bond.withdraw(id);
    }

    // ------------------------------------------------------------ M-2 withholding veto

    function test_M2_withholding_a_ballot_cannot_force_a_dismissal() public {
        vm.prank(owner);
        court.setTerms(10 ether, 2_500 ether, 0, 1 ether);
        _w(1);
        vm.prank(claimant);
        uint256 cid = court.file(id, 1_000 ether, "real");
        _seal(j1, cid, true); // 1500
        _seal(j2, cid, false); // 1000, will withhold
        _seal(j3, cid, true); // 500
        _w(3 days);
        _open(j1, cid, true);
        _open(j3, cid, true);
        _w(2 days);
        court.rule(cid);
        assertEq(uint8(court.caseInfo(cid).status), uint8(ZoirynCourt.Status.Upheld));
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 49_000 ether);
        court.settle(cid, j2);
        (uint128 s2,,,,,) = court.jurors(j2);
        assertEq(s2, 900 ether);
    }

    // ------------------------------------------------------------ low findings

    function test_L2_agent_wallet_cannot_vote_on_its_own_case() public {
        vm.prank(agent);
        court.stake(100 ether);
        _w(1);
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        bytes32 h = court.ballotHash(cid, agent, false, bytes32("s"));
        vm.prank(agent);
        vm.expectRevert(ZoirynCourt.Interested.selector);
        court.commitVote(cid, h);
    }

    function test_L3_minimum_weight_is_fixed_when_filed() public {
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        vm.prank(owner);
        court.setTerms(10 ether, 100 ether, 1000, 10_000 ether); // would shut everyone out
        _seal(j3, cid, true); // still allowed: the case keeps its own minimum
        assertEq(court.caseInfo(cid).minVote, 1 ether);
    }

    function test_L4_an_appeal_that_ends_without_a_decision_can_be_refiled() public {
        vm.prank(clerk);
        ledger.file(id, 1, 0, 600, bytes32(0));
        vm.prank(keeper);
        uint256 cid = court.appeal(id, 0, "e");
        _w(5 days);
        court.rule(cid); // nobody voted
        assertFalse(court.appealed(id, 0));
        vm.prank(keeper);
        court.appeal(id, 0, "again"); // still inside the 7-day window
    }

    function test_L5_bonds_cannot_leave_while_the_court_is_paused() public {
        vm.prank(keeper);
        bond.requestRelease(id, 1_000 ether);
        _w(7 days);
        vm.prank(owner);
        court.pause();
        vm.prank(keeper);
        vm.expectRevert(ZoirynBond.CourtPaused.selector);
        bond.withdraw(id);
        vm.prank(owner);
        court.unpause();
        vm.prank(keeper);
        bond.withdraw(id);
    }

    function test_L6_a_blocked_recipient_never_blocks_the_ruling() public {
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        _seal(j1, cid, true);
        _w(3 days);
        _open(j1, cid, true);
        _w(2 days);
        tok.setBlocked(claimant, true);
        court.rule(cid); // does not revert
        assertEq(court.credit(claimant), 10 ether + 1 ether); // deposit back plus the 1 claimed from the bond
        court.settle(cid, j1); // jurors are released
        (,, uint32 pending,,,) = court.jurors(j1);
        assertEq(pending, 0);
        tok.setBlocked(claimant, false);
        uint256 before = tok.balanceOf(claimant);
        vm.prank(claimant);
        court.withdrawCredit();
        assertEq(tok.balanceOf(claimant) - before, 11 ether);
    }

    function test_settle_twice_and_settle_before_ruling_fail() public {
        vm.prank(claimant);
        uint256 cid = court.file(id, 1 ether, "e");
        _seal(j1, cid, true);
        vm.expectRevert(ZoirynCourt.NotRuled.selector);
        court.settle(cid, j1);
        _w(5 days);
        court.rule(cid);
        court.settle(cid, j1);
        vm.expectRevert(ZoirynCourt.NothingToClaim.selector);
        court.settle(cid, j1);
    }
}
