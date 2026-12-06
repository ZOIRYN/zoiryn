// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console} from "forge-std/Test.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";
import {ZoirynArena} from "../src/ZoirynArena.sol";
import {ZoirynCourt} from "../src/ZoirynCourt.sol";
import {MockToken} from "./Zoiryn.t.sol";

/// Drives Bond and Court through random sequences of real actions (as keepers, sponsors,
/// claimants and jurors, with time passing), and tracks what each contract owes.
contract Handler is Test {
    ZoirynArchive public archive;
    ZoirynBond public bond;
    ZoirynLedger public ledger;
    ZoirynCourt public court;
    MockToken public tok;

    address[3] public keepers;
    address[5] public jurors;
    address public claimant;
    uint256[3] public ids;

    uint256 public now_;
    mapping(uint256 caseId => uint256) public collectedFrom;
    mapping(address juror => uint256) public sealedOpen; // ballots in cases not yet ruled
    uint256 public calls;
    uint256 public ruled;
    uint256 public collected;
    uint256 public appeals;
    uint256 public inherited;

    constructor() {
        now_ = 1_800_000_000;
        vm.warp(now_);
        archive = new ZoirynArchive();
        bond = new ZoirynBond(address(archive), address(this));
        ledger = new ZoirynLedger(address(archive), address(this));
        court = new ZoirynCourt(address(archive), address(bond), address(ledger), address(this));
        tok = new MockToken();
        bond.setToken(address(tok));
        bond.setCourt(address(court));
        ledger.setCourt(address(court));
        ledger.setClerk(address(this), true);
        court.setToken(address(tok));
        court.setTerms(10 ether, 50 ether, 1000, 1 ether);

        claimant = makeAddr("claimant");
        _fund(claimant);
        for (uint256 i; i < 3; i++) {
            keepers[i] = makeAddr(string(abi.encode("keeper", i)));
            _fund(keepers[i]);
            address agent = makeAddr(string(abi.encode("agent", i)));
            vm.prank(keepers[i]);
            ids[i] = archive.birth(agent, makeAddr(string(abi.encode("heir", i))), i == 0 ? 7 : 30, "");
            vm.prank(agent);
            archive.confirm(ids[i]);
        }
        for (uint256 i; i < 5; i++) {
            jurors[i] = makeAddr(string(abi.encode("juror", i)));
            _fund(jurors[i]);
            vm.prank(jurors[i]);
            court.stake((i + 1) * 100 ether);
        }
        now_ += 1;
        vm.warp(now_);
    }

    function _fund(address who) internal {
        tok.mint(who, 1_000_000 ether);
        vm.startPrank(who);
        tok.approve(address(bond), type(uint256).max);
        tok.approve(address(court), type(uint256).max);
        vm.stopPrank();
    }

    function _salt(address j, uint256 c) internal pure returns (bytes32) {
        return keccak256(abi.encode(j, c));
    }

    // ---------------------------------------------------------------- time

    /// time passes; jurors who are around open their sealed ballots (those in skipMask do not)
    function wait(uint256 secs, uint8 skipMask) external {
        now_ += bound(secs, 1 hours, 3 days);
        vm.warp(now_);
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) _revealCase(c, skipMask);
        calls++;
    }

    // ---------------------------------------------------------------- bond

    function post(uint256 who, uint256 which, uint256 amount) external {
        uint256 id = ids[which % 3];
        if (archive.isDeceased(id)) return;
        amount = bound(amount, 1, 10_000 ether);
        vm.prank(who % 2 == 0 ? keepers[which % 3] : claimant); // keeper or a sponsor
        bond.post(id, amount);
        calls++;
    }

    function requestRelease(uint256 which, uint256 amount) external {
        uint256 id = ids[which % 3];
        (uint128 held,,) = bond.bonds(id);
        if (held == 0 || archive.isDeceased(id)) return;
        vm.prank(keepers[which % 3]);
        bond.requestRelease(id, bound(amount, 1, held));
        calls++;
    }

    function withdraw(uint256 which) external {
        uint256 id = ids[which % 3];
        (, uint128 releasing, uint64 at) = bond.bonds(id);
        if (releasing == 0 || now_ < at || bond.openCases(id) > 0 || archive.isDeceased(id)) return;
        vm.prank(keepers[which % 3]);
        bond.withdraw(id);
        calls++;
    }

    function heartbeat(uint256 which) external {
        uint256 id = ids[which % 3];
        if (archive.isDeceased(id)) return;
        vm.prank(keepers[which % 3]);
        archive.heartbeat(id);
    }

    function passAway(uint256 which) external {
        uint256 id = ids[which % 3];
        if (archive.isDeceased(id)) return;
        ZoirynArchive.Specimen memory s = archive.specimen(id);
        if (now_ <= uint256(s.lastSeen) + uint256(s.willDays) * 1 days) return;
        archive.declareDeceased(id);
        calls++;
    }

    function inherit(uint256 which) external {
        uint256 id = ids[which % 3];
        (uint128 held,,) = bond.bonds(id);
        if (!archive.isDeceased(id) || held == 0 || bond.openCases(id) > 0) return;
        vm.prank(archive.heirOf(id));
        bond.inherit(id);
        inherited++;
        calls++;
    }

    // ---------------------------------------------------------------- jury

    function stake(uint256 j, uint256 amount) external {
        vm.prank(jurors[j % 5]);
        court.stake(bound(amount, 1 ether, 5_000 ether));
        calls++;
    }

    function requestLeave(uint256 j, uint256 amount) external {
        (uint128 s,,,,,) = court.jurors(jurors[j % 5]);
        if (s == 0) return;
        vm.prank(jurors[j % 5]);
        court.requestLeave(bound(amount, 1, s));
        calls++;
    }

    function leave(uint256 j) external {
        address who = jurors[j % 5];
        (,, uint32 pending, uint128 leaving, uint64 at,) = court.jurors(who);
        if (leaving == 0 || now_ < at || pending > 0) return;
        vm.prank(who);
        court.leave();
        calls++;
    }

    // ---------------------------------------------------------------- cases

    function fileClaim(uint256 which, uint256 amount) external {
        vm.prank(claimant);
        court.file(ids[which % 3], uint128(bound(amount, 1, 20_000 ether)), "e");
        calls++;
    }

    function grade(uint256 which, uint256 score) external {
        ledger.file(ids[which % 3], 1, 0, uint16(bound(score, 0, 1000)), bytes32(0));
    }

    function appeal(uint256 which) external {
        uint256 id = ids[which % 3];
        uint256 n = ledger.entryCount(id);
        if (n == 0 || court.appealed(id, n - 1) || !ledger.appealable(id, n - 1)) return;
        vm.prank(keepers[which % 3]);
        court.appeal(id, uint32(n - 1), "e");
        appeals++;
        calls++;
    }

    function _openCase(uint256 seed) internal view returns (uint256 c, bool ok) {
        uint256 n = court.caseCount();
        if (n == 0) return (0, false);
        c = (seed % n) + 1;
        ok = court.caseInfo(c).status == ZoirynCourt.Status.Open;
    }

    function seal(uint256 j, uint256 seed, bool uphold) external {
        (uint256 c, bool ok) = _openCase(seed);
        if (!ok) return;
        ZoirynCourt.Case memory k = court.caseInfo(c);
        address who = jurors[j % 5];
        (uint128 s, uint64 stakedAt,,,, uint128 reserved) = court.jurors(who);
        (bytes32 commit,,,,) = court.ballots(c, who);
        uint128 w = s - reserved;
        if (now_ >= k.voteEnd || commit != 0 || w == 0 || w < k.minVote || stakedAt >= k.openedAt) return;
        bytes32 h = court.ballotHash(c, who, uphold, _salt(who, c));
        vm.prank(who);
        court.commitVote(c, h);
        sealedOpen[who] += 1;
        calls++;
    }

    function _revealCase(uint256 c, uint8 skipMask) internal {
        ZoirynCourt.Case memory k = court.caseInfo(c);
        if (k.status != ZoirynCourt.Status.Open || now_ < k.voteEnd || now_ >= k.revealEnd) return;
        for (uint256 i; i < 5; i++) {
            if (skipMask & (1 << i) != 0) continue; // some jurors never open their ballot
            address who = jurors[i];
            (bytes32 commit, bool revealed,,,) = court.ballots(c, who);
            if (commit == 0 || revealed) continue;
            bool as_ = court.ballotHash(c, who, true, _salt(who, c)) == commit;
            vm.prank(who);
            court.revealVote(c, as_, _salt(who, c));
        }
    }

    /// rules every case whose reveal window has closed (O(1) each: no juror is touched)
    function ruleReady() external {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            ZoirynCourt.Case memory k = court.caseInfo(c);
            if (k.status != ZoirynCourt.Status.Open || now_ < k.revealEnd) continue;
            court.rule(c);
            ruled++;
            calls++;
        }
    }

    /// settles every ballot of every ruled case: cuts applied, rewards paid, locks released
    function settleAll(uint8 skipMask) external {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            ZoirynCourt.Case memory k = court.caseInfo(c);
            if (k.status == ZoirynCourt.Status.Open || k.status == ZoirynCourt.Status.None) continue;
            for (uint256 i; i < 5; i++) {
                if (skipMask & (1 << i) != 0) continue; // some ballots stay unsettled for a while
                address who = jurors[i];
                (bytes32 commit,,, bool settled,) = court.ballots(c, who);
                if (commit == 0 || settled) continue;
                uint256 before = tok.balanceOf(who);
                court.settle(c, who); // anyone may settle anyone
                collectedFrom[c] += tok.balanceOf(who) - before;
                sealedOpen[who] -= 1;
                collected++;
                calls++;
            }
        }
    }

    // ---------------------------------------------------------------- views for invariants

    function sumHeld() external view returns (uint256 total) {
        for (uint256 i; i < 3; i++) {
            (uint128 held,,) = bond.bonds(ids[i]);
            total += held;
        }
    }

    function sumStakes() external view returns (uint256 total) {
        for (uint256 i; i < 5; i++) {
            (uint128 s,,,,,) = court.jurors(jurors[i]);
            total += s;
        }
    }

    /// what the court still owes besides stakes: open deposits and uncollected pools
    function courtOwes() external view returns (uint256 owed) {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            ZoirynCourt.Case memory k = court.caseInfo(c);
            if (k.status == ZoirynCourt.Status.Open) owed += k.deposit;
            else owed += k.pool - collectedFrom[c];
        }
    }

    /// cuts decided by rulings but not yet applied to the losers' stakes
    function unappliedCuts() public view returns (uint256 total) {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            ZoirynCourt.Case memory k = court.caseInfo(c);
            if (k.status == ZoirynCourt.Status.Open || k.status == ZoirynCourt.Status.None) continue;
            bool decided = k.status != ZoirynCourt.Status.Dismissed;
            bool upheld = k.status == ZoirynCourt.Status.Upheld;
            for (uint256 i; i < 5; i++) {
                (bytes32 commit, bool revealed, bool uphold, bool settled, uint128 w) = court.ballots(c, jurors[i]);
                if (commit == 0 || settled) continue;
                if (!revealed || (decided && uphold != upheld)) total += court.cutOf(w);
            }
        }
    }

    /// what each juror has at risk: a tenth of every ballot not yet settled
    function reservedOf(address who) external view returns (uint256 total) {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            (bytes32 commit,,, bool settled, uint128 w) = court.ballots(c, who);
            if (commit != 0 && !settled) total += court.cutOf(w);
        }
    }

    function openClaimsAgainst(uint256 id) external view returns (uint256 open) {
        uint256 n = court.caseCount();
        for (uint256 c = 1; c <= n; c++) {
            ZoirynCourt.Case memory k = court.caseInfo(c);
            if (k.agentId == id && k.kind == ZoirynCourt.Kind.Claim && k.status == ZoirynCourt.Status.Open) open++;
        }
    }
}

contract ZoirynInvariantTest is Test {
    Handler h;

    function setUp() public {
        h = new Handler();
        targetContract(address(h));
    }

    /// shows the runs reached the deep paths (rulings, rewards, appeals, inheritance)
    function afterInvariant() public view {
        console.log("ruled %s collected %s appeals %s", h.ruled(), h.collected(), h.appeals());
        console.log("inherited %s", h.inherited());
    }

    /// every token in the Bond is accounted to some agent, and nothing more is promised
    function invariant_bond_books_balance() public view {
        assertEq(h.tok().balanceOf(address(h.bond())), h.bond().totalHeld());
        assertEq(h.bond().totalHeld(), h.sumHeld());
    }

    function invariant_bond_release_never_exceeds_held() public view {
        for (uint256 i; i < 3; i++) {
            (uint128 held, uint128 releasing,) = h.bond().bonds(h.ids(i));
            assertLe(releasing, held);
        }
    }

    /// a bond is frozen exactly while claims against it are open
    function invariant_bond_holds_match_open_claims() public view {
        for (uint256 i; i < 3; i++) {
            uint256 id = h.ids(i);
            assertEq(h.bond().openCases(id), h.openClaimsAgainst(id));
        }
    }

    function invariant_court_stakes_add_up() public view {
        assertEq(h.court().totalStaked(), h.sumStakes());
    }

    /// the court can always pay every stake (less cuts already decided), every open deposit,
    /// every unpaid reward and every credit
    function invariant_court_is_solvent() public view {
        uint256 owed = h.court().totalStaked() - h.unappliedCuts() + h.courtOwes() + h.court().totalCredit();
        assertGe(h.tok().balanceOf(address(h.court())), owed);
    }

    /// a juror is locked in exactly the ballots they have not settled yet
    function invariant_juror_locks_match_unsettled_ballots() public view {
        for (uint256 i; i < 5; i++) {
            (,, uint32 pending,,,) = h.court().jurors(h.jurors(i));
            assertEq(pending, h.sealedOpen(h.jurors(i)));
        }
    }

    /// what a juror has at risk is exactly a tenth of each unsettled ballot, and never more than their stake
    function invariant_reserved_stake_covers_every_cut() public view {
        for (uint256 i; i < 5; i++) {
            (uint128 s,,,,, uint128 reserved) = h.court().jurors(h.jurors(i));
            assertEq(reserved, h.reservedOf(h.jurors(i)));
            assertLe(reserved, s);
        }
    }
}

/// Arena payouts under random answers and outcomes.
contract ZoirynArenaFuzzTest is Test {
    ZoirynArchive archive;
    ZoirynArena arena;
    MockToken tok;
    address clerk = makeAddr("clerk");
    uint256[4] ids;
    address[4] keepers;

    function setUp() public {
        vm.warp(1_800_000_000);
        archive = new ZoirynArchive();
        arena = new ZoirynArena(address(archive), address(this));
        tok = new MockToken();
        arena.setToken(address(tok));
        arena.setClerk(clerk);
        for (uint256 i; i < 4; i++) {
            keepers[i] = makeAddr(string(abi.encode("k", i)));
            address agent = makeAddr(string(abi.encode("a", i)));
            tok.mint(keepers[i], 1_000 ether);
            vm.prank(keepers[i]);
            tok.approve(address(arena), type(uint256).max);
            vm.prank(keepers[i]);
            ids[i] = archive.birth(agent, keepers[i], 30, "");
            vm.prank(agent);
            archive.confirm(ids[i]);
        }
    }

    function testFuzz_payouts_never_exceed_the_pot(int64[4] memory answers, int64 outcome, uint8 revealMask, uint96 fee, uint8 dp) public {
        fee = uint96(bound(fee, 0, 100 ether));
        uint256 t = 1_800_000_000;
        uint256 r = arena.open("q", uint64(t + 1 hours), uint64(t + 2 hours), fee, uint8(bound(dp, 0, 18)));
        for (uint256 i; i < 4; i++) {
            bytes32 c = arena.commitment(r, ids[i], answers[i], bytes32(i + 1));
            vm.prank(keepers[i]);
            arena.enter(r, ids[i], c);
        }
        vm.warp(t + 1 hours);
        for (uint256 i; i < 4; i++) {
            if (revealMask & (1 << i) != 0) arena.reveal(r, ids[i], answers[i], bytes32(i + 1));
        }
        vm.warp(t + 2 hours);
        vm.prank(clerk);
        arena.settle(r, outcome, bytes32(0));

        uint256 paid;
        uint256 winners;
        for (uint256 i; i < 4; i++) {
            uint256 before = tok.balanceOf(keepers[i]);
            try arena.claim(r, ids[i]) {
                paid += tok.balanceOf(keepers[i]) - before;
                winners++;
                vm.expectRevert(ZoirynArena.NothingToClaim.selector);
                arena.claim(r, ids[i]); // never twice
            } catch {}
        }
        uint256 pot = uint256(fee) * 4;
        assertLe(paid, pot);
        if (revealMask & 0x0f == 0) assertEq(paid, pot); // nobody opened: everyone refunded
        else assertLt(pot - paid, winners == 0 ? 1 : winners); // only rounding dust stays behind
    }

    function testFuzz_wrong_reveal_never_opens(int64 answer, int64 other, bytes32 salt, bytes32 otherSalt) public {
        vm.assume(answer != other || salt != otherSalt);
        uint256 t = 1_800_000_000;
        uint256 r = arena.open("q", uint64(t + 1 hours), uint64(t + 2 hours), 0, 6);
        bytes32 c = arena.commitment(r, ids[0], answer, salt);
        vm.prank(keepers[0]);
        arena.enter(r, ids[0], c);
        vm.warp(t + 1 hours);
        vm.expectRevert(ZoirynArena.BadReveal.selector);
        arena.reveal(r, ids[0], other, otherSalt);
    }
}
