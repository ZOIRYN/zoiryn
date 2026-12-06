// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynWorks} from "../src/ZoirynWorks.sol";
import {ZoirynVault} from "../src/ZoirynVault.sol";
import {ZoirynArena} from "../src/ZoirynArena.sol";
import {ZoirynCourt} from "../src/ZoirynCourt.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";
import {MockToken} from "./Zoiryn.t.sol";

contract Target {
    uint256 public hits;
    function ping() external payable { hits++; }
    function other() external { hits += 100; }
}

contract ZoirynLifeTest is Test {
    ZoirynArchive archive;
    ZoirynBond bond;
    ZoirynWorks works;
    ZoirynArena arena;
    ZoirynCourt court;
    ZoirynLedger ledger;
    MockToken tok;
    Target target;

    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    address agent = makeAddr("agent");
    address heir = makeAddr("heir");
    address clerk = makeAddr("clerk");
    address claimant = makeAddr("claimant");
    address j1 = makeAddr("j1");
    address j2 = makeAddr("j2");
    address j3 = makeAddr("j3");
    address keeper2 = makeAddr("keeper2");
    address agent2 = makeAddr("agent2");

    uint256 id;
    uint256 id2;

    function setUp() public {
        vm.warp(1_800_000_000);
        archive = new ZoirynArchive();
        bond = new ZoirynBond(address(archive), owner);
        works = new ZoirynWorks(address(archive));
        arena = new ZoirynArena(address(archive), owner);
        ledger = new ZoirynLedger(address(archive), owner);
        court = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);
        tok = new MockToken();
        target = new Target();

        vm.startPrank(owner);
        bond.setToken(address(tok));
        bond.setCourt(address(court));
        ledger.setCourt(address(court));
        ledger.setClerk(clerk, true);
        arena.setToken(address(tok));
        arena.setClerk(clerk);
        court.setToken(address(tok));
        court.setTerms(10 ether, 100 ether, 0, 1 ether);
        vm.stopPrank();

        address[6] memory people = [keeper, keeper2, claimant, j1, j2, j3];
        for (uint256 i; i < people.length; i++) {
            tok.mint(people[i], 10_000 ether);
            vm.startPrank(people[i]);
            tok.approve(address(bond), type(uint256).max);
            tok.approve(address(arena), type(uint256).max);
            tok.approve(address(court), type(uint256).max);
            vm.stopPrank();
        }

        vm.prank(keeper);
        id = archive.birth(agent, heir, 30, "");
        vm.prank(keeper2);
        id2 = archive.birth(agent2, heir, 30, "");
        vm.prank(agent);
        archive.confirm(id);
        vm.prank(agent2);
        archive.confirm(id2);
    }

    // ------------------------------------------------------------ vault

    function _vault() internal returns (ZoirynVault v) {
        vm.prank(keeper);
        v = ZoirynVault(payable(works.open(id)));
        vm.deal(address(v), 10 ether);
    }

    function test_works_opens_at_predicted_address_once() public {
        address predicted = works.predict(id);
        vm.prank(keeper);
        address v = works.open(id);
        assertEq(v, predicted);
        vm.prank(keeper);
        vm.expectRevert(ZoirynWorks.AlreadyOpen.selector);
        works.open(id);
        vm.prank(agent);
        vm.expectRevert(ZoirynWorks.NotKeeper.selector);
        works.open(id2);
    }

    function test_vault_only_mandated_calls() public {
        ZoirynVault v = _vault();
        bytes memory ping = abi.encodeCall(Target.ping, ());
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ZoirynVault.NotAllowed.selector, address(target), Target.ping.selector));
        v.execute(address(target), 0, ping);

        vm.prank(keeper);
        v.allow(address(target), Target.ping.selector, true);
        vm.prank(agent);
        v.execute(address(target), 0, ping);
        assertEq(target.hits(), 1);

        vm.prank(keeper);
        vm.expectRevert(ZoirynVault.NotAgent.selector);
        v.execute(address(target), 0, ping);
    }

    function test_vault_daily_limit_on_native() public {
        ZoirynVault v = _vault();
        vm.startPrank(keeper);
        v.allow(address(target), Target.ping.selector, true);
        v.setLimit(address(0), 1 ether);
        vm.stopPrank();
        bytes memory ping = abi.encodeCall(Target.ping, ());

        vm.prank(agent);
        v.execute(address(target), 0.6 ether, ping);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ZoirynVault.OverLimit.selector, address(0), 1.2 ether, 1 ether));
        v.execute(address(target), 0.6 ether, ping);

        vm.warp(block.timestamp + 1 days);
        vm.prank(agent);
        v.execute(address(target), 0.6 ether, ping);
        assertEq(address(target).balance, 1.2 ether);
    }

    function test_vault_working_hours() public {
        ZoirynVault v = _vault();
        vm.startPrank(keeper);
        v.allow(address(target), Target.ping.selector, true);
        // after hours only: 22:00 to 05:59 UTC
        uint24 mask = uint24((1 << 22) | (1 << 23) | 0x3f);
        v.setHours(mask);
        vm.stopPrank();
        bytes memory ping = abi.encodeCall(Target.ping, ());

        uint256 day = (block.timestamp / 1 days) * 1 days;
        vm.warp(day + 12 hours);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ZoirynVault.OffHours.selector, 12));
        v.execute(address(target), 0, ping);

        vm.warp(day + 23 hours);
        vm.prank(agent);
        v.execute(address(target), 0, ping);
        assertEq(target.hits(), 1);
    }

    function test_vault_keeper_withdraws_anytime_and_closed_file_stops_agent() public {
        ZoirynVault v = _vault();
        vm.prank(keeper);
        v.withdraw(address(0), 4 ether, keeper);
        assertEq(keeper.balance, 4 ether);

        vm.prank(keeper);
        v.allow(address(target), Target.ping.selector, true);
        vm.warp(block.timestamp + 31 days);
        archive.declareDeceased(id);
        vm.prank(agent);
        vm.expectRevert(ZoirynVault.Closed.selector);
        v.execute(address(target), 0, abi.encodeCall(Target.ping, ()));
    }

    function test_vault_implementation_cannot_be_initialized() public {
        ZoirynVault impl = ZoirynVault(payable(works.implementation()));
        vm.expectRevert();
        impl.initialize(address(archive), 1);
    }

    // ------------------------------------------------------------ arena

    function test_arena_closest_sealed_answer_takes_pot() public {
        vm.prank(owner);
        uint256 r = arena.open("HYPE at T", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 50 ether, 6);

        bytes32 c1 = arena.commitment(r, id, 100, "s1");
        bytes32 c2 = arena.commitment(r, id2, 130, "s2");
        vm.prank(agent);
        vm.expectRevert(); // agent wallet holds no tokens
        arena.enter(r, id, c1);

        vm.prank(keeper);
        arena.enter(r, id, c1);
        vm.prank(keeper2);
        arena.enter(r, id2, c2);

        vm.prank(keeper);
        vm.expectRevert(ZoirynArena.NotLocked.selector);
        arena.reveal(r, id, 100, "s1");

        vm.warp(1_800_000_000 + 1 hours);
        vm.expectRevert(ZoirynArena.BadReveal.selector);
        arena.reveal(r, id, 101, "s1");
        arena.reveal(r, id, 100, "s1");
        arena.reveal(r, id2, 130, "s2");

        vm.warp(1_800_000_000 + 2 hours);
        vm.prank(clerk);
        arena.settle(r, 120, keccak256("pool read"));

        assertFalse(arena.isWinner(r, id));
        assertTrue(arena.isWinner(r, id2));
        vm.expectRevert(ZoirynArena.NothingToClaim.selector);
        arena.claim(r, id);
        uint256 before = tok.balanceOf(keeper2);
        arena.claim(r, id2);
        assertEq(tok.balanceOf(keeper2) - before, 100 ether);
    }

    function test_arena_refunds_if_nobody_reveals() public {
        vm.prank(owner);
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 20 ether, 6);
        vm.prank(keeper);
        arena.enter(r, id, bytes32("x"));
        vm.warp(block.timestamp + 2 hours);
        vm.prank(clerk);
        arena.settle(r, 1, bytes32(0));
        uint256 before = tok.balanceOf(keeper);
        arena.claim(r, id);
        assertEq(tok.balanceOf(keeper) - before, 20 ether);
    }

    // ------------------------------------------------------------ court

    function _jurors() internal {
        vm.prank(j1);
        court.stake(300 ether);
        vm.prank(j2);
        court.stake(200 ether);
        vm.prank(j3);
        court.stake(100 ether);
        vm.warp(block.timestamp + 1);
    }

    struct Sealed {
        address juror;
        uint256 caseId;
        bool uphold;
    }

    Sealed[] internal sealedBallots;

    function _salt(address j) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(j)));
    }

    function _vote(address j, uint256 c, bool uphold) internal {
        bytes32 h = court.ballotHash(c, j, uphold, _salt(j));
        vm.prank(j);
        court.commitVote(c, h);
        sealedBallots.push(Sealed(j, c, uphold));
    }

    /// moves past voting, opens every sealed ballot of the case, then past the reveal window
    function _openBallots(uint256 c) internal {
        (,,,, uint64 openedAt,,,,,,,,,,,,,,,) = court.cases(c);
        vm.warp(uint256(openedAt) + court.VOTE_PERIOD());
        for (uint256 i; i < sealedBallots.length; i++) {
            Sealed memory b = sealedBallots[i];
            if (b.caseId != c) continue;
            vm.prank(b.juror);
            court.revealVote(c, b.uphold, _salt(b.juror));
        }
        vm.warp(uint256(openedAt) + court.VOTE_PERIOD() + court.REVEAL_PERIOD());
    }

    function test_court_upheld_cuts_bond_pays_claimant_and_cuts_minority() public {
        vm.prank(keeper);
        bond.post(id, 1_000 ether);
        _jurors();

        vm.prank(claimant);
        uint256 c = court.file(id, 400 ether, "ipfs://evidence");
        vm.prank(keeper);
        court.answer(c, "ipfs://reply");

        _vote(j1, c, true);
        _vote(j2, c, true);
        _vote(j3, c, false);
        _openBallots(c);

        vm.prank(j3);
        court.requestLeave(100 ether);
        vm.warp(block.timestamp + 7 days);
        vm.prank(j3);
        vm.expectRevert(ZoirynCourt.Locked.selector);
        court.leave();

        uint256 before = tok.balanceOf(claimant);
        court.rule(c);
        assertEq(tok.balanceOf(claimant) - before, 400 ether + 10 ether);
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 600 ether);

        court.settle(c, j3); // the minority ballot is settled: its tenth is cut
        (uint128 j3stake,,,,,) = court.jurors(j3);
        assertEq(j3stake, 90 ether);

        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(c);
        assertEq(tok.balanceOf(j1) - b1, 6 ether); // 10 * 300/500

        vm.prank(j3);
        court.leave();
        assertEq(tok.balanceOf(j3), 10_000 ether - 100 ether + 90 ether);
    }

    function test_court_stake_after_filing_has_no_weight() public {
        vm.prank(claimant);
        uint256 c = court.file(id, 1 ether, "e");
        vm.prank(j1);
        court.stake(500 ether);
        vm.prank(j1);
        vm.expectRevert(ZoirynCourt.NoWeight.selector);
        court.commitVote(c, bytes32("sealed"));
    }

    function test_court_rejected_deposit_goes_to_majority() public {
        _jurors();
        vm.prank(claimant);
        uint256 c = court.file(id, 50 ether, "weak");
        _vote(j1, c, false);
        _vote(j3, c, true);
        _openBallots(c);
        court.rule(c);
        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(c);
        assertEq(tok.balanceOf(j1) - b1, 10 ether + 10 ether); // deposit + j3's 10%
    }

    function test_court_below_quorum_is_dismissed_and_refunded() public {
        vm.prank(j3);
        court.stake(50 ether);
        vm.warp(block.timestamp + 1);
        vm.prank(claimant);
        uint256 c = court.file(id, 5 ether, "e");
        _vote(j3, c, true);
        _openBallots(c);
        uint256 before = tok.balanceOf(claimant);
        court.rule(c);
        assertEq(tok.balanceOf(claimant) - before, 8 ether); // a fifth of the deposit goes to the keeper
        (,,,,,, ZoirynCourt.Status st,,,,,,,,,,,,,) = court.cases(c);
        assertEq(uint8(st), uint8(ZoirynCourt.Status.Dismissed));
    }

    // ------------------------------------------------------------ security fixes

    function test_arena_extreme_answer_cannot_lock_the_pot() public {
        vm.prank(owner);
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 10 ether, 6);
        int256 evil = type(int256).min;
        bytes32 c1 = arena.commitment(r, id, evil, "x");
        vm.prank(keeper);
        arena.enter(r, id, c1);
        vm.warp(1_800_000_000 + 1 hours);
        vm.expectRevert(ZoirynArena.OutOfRange.selector);
        arena.reveal(r, id, evil, "x");
    }

    function test_arena_refunds_when_clerk_never_settles() public {
        vm.prank(owner);
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 10 ether, 6);
        bytes32 c1 = arena.commitment(r, id, 5, "s");
        vm.prank(keeper);
        arena.enter(r, id, c1);
        vm.warp(1_800_000_000 + 1 hours);
        arena.reveal(r, id, 5, "s");
        vm.warp(1_800_000_000 + 2 hours + 3 days + 1);
        assertTrue(arena.abandoned(r));
        vm.prank(clerk);
        vm.expectRevert(ZoirynArena.SettleClosed.selector);
        arena.settle(r, 5, bytes32(0));
        uint256 before = tok.balanceOf(keeper);
        arena.claim(r, id);
        assertEq(tok.balanceOf(keeper) - before, 10 ether);
    }

    function test_arena_rejects_zero_commit_and_unconfirmed_agents() public {
        vm.prank(owner);
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 6);
        vm.prank(keeper);
        vm.expectRevert(ZoirynArena.ZeroCommit.selector);
        arena.enter(r, id, bytes32(0));
        vm.prank(keeper);
        uint256 raw = archive.birth(makeAddr("unconfirmed"), heir, 30, "");
        vm.prank(keeper);
        vm.expectRevert(ZoirynArena.Unconfirmed.selector);
        arena.enter(r, raw, bytes32("c"));
    }

    function test_vault_forbids_approvals_and_meters_hype_by_default() public {
        ZoirynVault v = _vault();
        vm.startPrank(keeper);
        v.allow(address(tok), 0x095ea7b3, true); // keeper even allows approve
        v.allow(address(target), Target.ping.selector, true);
        vm.stopPrank();
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ZoirynVault.Forbidden.selector, bytes4(0x095ea7b3)));
        v.execute(address(tok), 0, abi.encodeWithSelector(0x095ea7b3, agent, type(uint256).max));
        // no HYPE allowance set: sending value is refused
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ZoirynVault.OverLimit.selector, address(0), 1 ether, 0));
        v.execute(address(target), 1 ether, abi.encodeCall(Target.ping, ()));
    }

    function test_vault_heir_can_recover_after_death() public {
        ZoirynVault v = _vault();
        vm.warp(block.timestamp + 31 days);
        archive.declareDeceased(id);
        vm.prank(heir);
        v.withdraw(address(0), 10 ether, heir);
        assertEq(heir.balance, 10 ether);
        vm.prank(agent);
        vm.expectRevert(ZoirynVault.NotKeeperOrHeir.selector);
        v.withdraw(address(0), 0, agent);
    }

    function test_court_needs_terms_and_bars_interested_voters() public {
        ZoirynCourt fresh = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);
        vm.prank(owner);
        fresh.setToken(address(tok));
        vm.prank(claimant);
        vm.expectRevert(ZoirynCourt.TermsNotSet.selector);
        fresh.file(id, 1 ether, "e");

        vm.prank(keeper);
        court.stake(500 ether);
        vm.prank(claimant);
        court.stake(500 ether);
        vm.warp(block.timestamp + 1);
        vm.prank(claimant);
        uint256 c = court.file(id, 1 ether, "e");
        vm.prank(claimant);
        vm.expectRevert(ZoirynCourt.Interested.selector);
        court.commitVote(c, bytes32("sealed"));
        vm.prank(keeper);
        vm.expectRevert(ZoirynCourt.Interested.selector);
        court.commitVote(c, bytes32("sealed"));
    }

    function test_bond_frozen_while_claim_open() public {
        vm.prank(keeper);
        bond.post(id, 100 ether);
        vm.prank(keeper);
        bond.requestRelease(id, 100 ether);
        vm.prank(claimant);
        uint256 c = court.file(id, 50 ether, "e");
        vm.warp(block.timestamp + 7 days);
        vm.prank(keeper);
        vm.expectRevert(ZoirynBond.UnderClaim.selector);
        bond.withdraw(id);
        court.rule(c); // no votes: dismissed, hold released, the keeper is paid for the freeze
        vm.prank(keeper);
        bond.withdraw(id);
        assertEq(tok.balanceOf(keeper), 10_002 ether);
    }

    function test_quorum_is_fixed_when_filed() public {
        _jurors();
        vm.prank(claimant);
        uint256 c = court.file(id, 1 ether, "e");
        vm.prank(owner);
        court.setTerms(10 ether, 1_000_000 ether, 0, 1 ether);
        (,,,,,,,,,,, uint128 q,,,,,,,,) = court.cases(c);
        assertEq(q, 100 ether);
    }
}
