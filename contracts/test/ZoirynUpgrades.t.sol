// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";
import {ZoirynArena} from "../src/ZoirynArena.sol";
import {ZoirynCourt} from "../src/ZoirynCourt.sol";
import {Guarded} from "../src/Guarded.sol";
import {MockToken} from "./Zoiryn.t.sol";

/// Per-round arena decimals, sealed jury ballots, grade appeals, and the guard
/// (two-step ownership for a multisig plus an emergency pause).
contract ZoirynUpgradesTest is Test {
    ZoirynArchive archive;
    ZoirynBond bond;
    ZoirynLedger ledger;
    ZoirynArena arena;
    ZoirynCourt court;
    MockToken tok;

    address owner = makeAddr("owner");
    address multisig = makeAddr("multisig");
    address guardian = makeAddr("guardian");
    address keeper = makeAddr("keeper");
    address agent = makeAddr("agent");
    address heir = makeAddr("heir");
    address clerk = makeAddr("clerk");
    address claimant = makeAddr("claimant");
    address stranger = makeAddr("stranger");
    address j1 = makeAddr("j1");
    address j2 = makeAddr("j2");
    address j3 = makeAddr("j3");

    uint256 id;
    uint256 constant T0 = 1_800_000_000;

    function setUp() public {
        vm.warp(T0);
        archive = new ZoirynArchive();
        bond = new ZoirynBond(address(archive), owner);
        ledger = new ZoirynLedger(address(archive), owner);
        arena = new ZoirynArena(address(archive), owner);
        court = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);
        tok = new MockToken();

        vm.startPrank(owner);
        bond.setToken(address(tok));
        bond.setCourt(address(court));
        ledger.setCourt(address(court));
        ledger.setClerk(clerk, true);
        arena.setToken(address(tok));
        arena.setClerk(clerk);
        arena.setHost(clerk);
        court.setToken(address(tok));
        court.setTerms(10 ether, 100 ether, 0, 1 ether);
        bond.setGuardian(guardian);
        ledger.setGuardian(guardian);
        arena.setGuardian(guardian);
        court.setGuardian(guardian);
        vm.stopPrank();

        address[6] memory people = [keeper, claimant, j1, j2, j3, clerk];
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
        vm.prank(agent);
        archive.confirm(id);

        vm.prank(j1);
        court.stake(300 ether);
        vm.prank(j2);
        court.stake(200 ether);
        vm.prank(j3);
        court.stake(100 ether);
        vm.warp(T0 + 1);
    }

    // ------------------------------------------------------------ helpers

    function _salt(address j) internal pure returns (bytes32) {
        return keccak256(abi.encode("salt", j));
    }

    function _seal(address j, uint256 c, bool uphold) internal {
        bytes32 h = court.ballotHash(c, j, uphold, _salt(j));
        vm.prank(j);
        court.commitVote(c, h);
    }

    function _open(address j, uint256 c, bool uphold) internal {
        vm.prank(j);
        court.revealVote(c, uphold, _salt(j));
    }

    function _times(uint256 c) internal view returns (uint64 voteEnd, uint64 revealEnd) {
        ZoirynCourt.Case memory k = court.caseInfo(c);
        return (k.voteEnd, k.revealEnd);
    }

    function _toReveal(uint256 c) internal {
        (uint64 v,) = _times(c);
        vm.warp(v);
    }

    function _toRuling(uint256 c) internal {
        (, uint64 r) = _times(c);
        vm.warp(r);
    }

    // ------------------------------------------------------------ arena decimals and host

    function test_arena_round_carries_its_own_decimals() public {
        vm.prank(clerk); // the host opens rounds without the owner
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 12);
        (,,,,,,,,,,,, uint8 dp) = arena.rounds(r);
        assertEq(dp, 12);

        vm.prank(owner);
        vm.expectRevert(ZoirynArena.BadDecimals.selector);
        arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 19);

        vm.prank(stranger);
        vm.expectRevert(ZoirynArena.NotHost.selector);
        arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 6);
    }

    function test_arena_tiny_price_is_decided_at_high_precision() public {
        // a token priced at 4.2e-8 HYPE: at 6 decimals every answer would round to 0
        vm.prank(clerk);
        uint256 r = arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 12);
        int256 close = 42_000; // 4.2e-8 at 12 decimals
        bytes32 sealedAnswer = arena.commitment(r, id, close, "a");
        vm.prank(keeper);
        arena.enter(r, id, sealedAnswer);
        vm.warp(T0 + 1 + 1 hours);
        arena.reveal(r, id, close, "a");
        vm.warp(T0 + 1 + 2 hours);
        vm.prank(clerk);
        arena.settle(r, 41_870, bytes32(0));
        assertTrue(arena.isWinner(r, id));
        (,,,, int256 outcome,,,,,,,,) = arena.rounds(r);
        assertEq(outcome, 41_870);
    }

    // ------------------------------------------------------------ sealed ballots

    function test_ballots_stay_sealed_until_voting_ends() public {
        uint256 c = _file();
        _seal(j1, c, true);
        _seal(j2, c, false);

        ZoirynCourt.Case memory k = court.caseInfo(c);
        assertEq(k.forWeight + k.againstWeight, 0); // nothing readable yet
        assertEq(k.sealedCount, 2);
        assertEq(k.sealedWeight, 500 ether);

        vm.prank(j1);
        vm.expectRevert(ZoirynCourt.VotingOpen.selector);
        court.revealVote(c, true, _salt(j1));

        _toReveal(c);
        vm.prank(j3);
        vm.expectRevert(ZoirynCourt.VotingOver.selector);
        court.commitVote(c, bytes32("late"));
        vm.prank(j1);
        vm.expectRevert(ZoirynCourt.BadReveal.selector);
        court.revealVote(c, false, _salt(j1)); // not what was sealed
        _open(j1, c, true);
        k = court.caseInfo(c);
        assertEq(k.forWeight, 300 ether);
    }

    function test_unopened_ballot_is_cut_and_paid_to_the_majority() public {
        vm.prank(keeper);
        bond.post(id, 1_000 ether);
        uint256 c = _file();
        _seal(j1, c, true);
        _seal(j2, c, true);
        _seal(j3, c, false); // j3 never opens it
        _toReveal(c);
        _open(j1, c, true);
        _open(j2, c, true);
        _toRuling(c);
        court.rule(c);

        court.settle(c, j3); // anyone may settle a ballot; this one is cut
        (uint128 j3stake,,,,,) = court.jurors(j3);
        assertEq(j3stake, 90 ether);
        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(c);
        assertEq(tok.balanceOf(j1) - b1, 6 ether); // 10 * 300/500
        vm.prank(j3);
        vm.expectRevert(ZoirynCourt.NothingToClaim.selector);
        court.collect(c);
    }

    function test_unopened_ballots_forfeit_to_the_side_that_opened() public {
        uint256 c = _file();
        _seal(j1, c, true); // never opened
        _seal(j2, c, false); // never opened
        _seal(j3, c, false);
        _toReveal(c);
        _open(j3, c, false); // 100 opened, meets the quorum of 100
        _toRuling(c);
        court.rule(c);
        ZoirynCourt.Case memory k = court.caseInfo(c);
        assertEq(uint8(k.status), uint8(ZoirynCourt.Status.Rejected));
        assertEq(k.pool, 60 ether); // deposit 10 + j1 cut 30 + j2 cut 20
        uint256 b3 = tok.balanceOf(j3);
        vm.prank(j3);
        court.collect(c);
        assertEq(tok.balanceOf(j3) - b3, 60 ether);
    }

    function test_nobody_opens_returns_deposit_and_forfeits_to_claimant() public {
        uint256 c = _file();
        _seal(j1, c, true);
        _toRuling(c);
        uint256 before = tok.balanceOf(claimant);
        court.rule(c);
        assertEq(tok.balanceOf(claimant) - before, 8 ether + 30 ether); // deposit less the keeper's fifth, plus j1's forfeit
        court.settle(c, j1);
        ZoirynCourt.Case memory k = court.caseInfo(c);
        assertEq(uint8(k.status), uint8(ZoirynCourt.Status.Dismissed));
        assertEq(court.totalStaked(), 570 ether);
    }

    function test_tie_is_dismissed_and_openers_split_forfeits() public {
        address j4 = makeAddr("j4");
        tok.mint(j4, 600 ether);
        vm.startPrank(j4);
        tok.approve(address(court), type(uint256).max);
        court.stake(600 ether);
        vm.stopPrank();
        vm.warp(block.timestamp + 1);
        uint256 c = _file();
        _seal(j1, c, false); // 300
        _seal(j2, c, true); // 200
        _seal(j3, c, true); // 100
        _seal(j4, c, true); // 600, never opened
        _toReveal(c);
        _open(j1, c, false);
        _open(j2, c, true);
        _open(j3, c, true);
        _toRuling(c);
        uint256 before = tok.balanceOf(claimant);
        court.rule(c);
        ZoirynCourt.Case memory k = court.caseInfo(c);
        assertEq(uint8(k.status), uint8(ZoirynCourt.Status.Dismissed)); // 300 against 300
        assertEq(tok.balanceOf(claimant) - before, 8 ether); // deposit back, less the keeper's fifth
        assertEq(k.pool, 60 ether); // j4's tenth
        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(c);
        assertEq(tok.balanceOf(j1) - b1, 30 ether); // 60 * 300/600, whichever side
        uint256 b3 = tok.balanceOf(j3);
        vm.prank(j3);
        court.collect(c);
        assertEq(tok.balanceOf(j3) - b3, 10 ether);
    }

    // ------------------------------------------------------------ appeals

    function _grade() internal returns (uint32 index) {
        vm.prank(clerk);
        ledger.file(id, 4, 1, 650, keccak256("bundle"));
        return uint32(ledger.entryCount(id) - 1);
    }

    function test_keeper_appeals_a_grade_and_jury_strikes_it() public {
        vm.prank(clerk);
        ledger.file(id, 9, 0, 1000, bytes32(0));
        uint32 bad = _grade();
        assertEq(ledger.latest(id).score, 650);

        vm.prank(stranger);
        vm.expectRevert(ZoirynCourt.NotKeeper.selector);
        court.appeal(id, bad, "e");

        vm.prank(keeper);
        uint256 c = court.appeal(id, bad, "ipfs://clerk-miscounted");
        assertEq(bond.openCases(id), 0); // an appeal does not freeze the bond

        vm.prank(keeper);
        vm.expectRevert(ZoirynCourt.NotAppealable.selector);
        court.appeal(id, bad, "again");

        vm.prank(clerk);
        court.answer(c, "ipfs://clerk-reply");
        vm.prank(clerk);
        vm.expectRevert(ZoirynCourt.Interested.selector);
        court.commitVote(c, bytes32("sealed"));

        _seal(j1, c, true);
        _seal(j2, c, true);
        _toReveal(c);
        _open(j1, c, true);
        _open(j2, c, true);
        _toRuling(c);
        uint256 before = tok.balanceOf(keeper);
        court.rule(c);
        assertEq(tok.balanceOf(keeper) - before, 10 ether);
        assertTrue(ledger.entry(id, bad).struck);
        assertEq(ledger.latest(id).score, 1000); // the struck grade no longer counts
    }

    function test_rejected_appeal_keeps_grade_and_pays_jurors() public {
        uint32 g = _grade();
        vm.prank(keeper);
        uint256 c = court.appeal(id, g, "e");
        _seal(j1, c, false);
        _toReveal(c);
        _open(j1, c, false);
        _toRuling(c);
        court.rule(c);
        assertFalse(ledger.entry(id, g).struck);
        uint256 b1 = tok.balanceOf(j1);
        vm.prank(j1);
        court.collect(c);
        assertEq(tok.balanceOf(j1) - b1, 10 ether);
    }

    function test_appeal_window_closes() public {
        uint32 g = _grade();
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(keeper);
        vm.expectRevert(ZoirynCourt.NotAppealable.selector);
        court.appeal(id, g, "late");
        vm.prank(stranger);
        vm.expectRevert(ZoirynLedger.NotCourt.selector);
        ledger.strike(id, g, 0);
    }

    // ------------------------------------------------------------ guard

    function test_guardian_pauses_new_business_but_money_still_leaves() public {
        vm.prank(keeper);
        bond.post(id, 100 ether);
        vm.prank(keeper);
        bond.requestRelease(id, 100 ether);

        vm.prank(stranger);
        vm.expectRevert(Guarded.NotGuardian.selector);
        bond.pause();

        vm.startPrank(guardian);
        bond.pause();
        ledger.pause();
        arena.pause();
        court.pause();
        vm.stopPrank();

        vm.prank(keeper);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        bond.post(id, 1 ether);
        vm.prank(clerk);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        ledger.file(id, 0, 0, 1000, bytes32(0));
        vm.prank(clerk);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        arena.open("q", uint64(block.timestamp + 1 hours), uint64(block.timestamp + 2 hours), 0, 6);
        vm.prank(claimant);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        court.file(id, 1 ether, "e");
        vm.prank(j1);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        court.stake(1 ether);

        // juror withdrawals keep working; bonds wait while the court cannot take claims
        vm.warp(T0 + 8 days);
        vm.prank(keeper);
        vm.expectRevert(ZoirynBond.CourtPaused.selector);
        bond.withdraw(id);
        vm.prank(owner);
        court.unpause();
        vm.prank(keeper);
        bond.withdraw(id);
        vm.prank(j1);
        court.requestLeave(300 ether);
        vm.warp(T0 + 16 days);
        vm.prank(j1);
        court.leave();

        // only the owner lifts the pause
        vm.prank(guardian);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guardian));
        bond.unpause();
        vm.prank(owner);
        bond.unpause();
        vm.prank(keeper);
        bond.post(id, 1 ether);
    }

    function test_ownership_moves_to_multisig_in_two_steps() public {
        vm.prank(owner);
        court.transferOwnership(multisig);
        assertEq(court.owner(), owner); // nothing changes until the multisig accepts
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        court.acceptOwnership();
        vm.prank(multisig);
        court.acceptOwnership();
        assertEq(court.owner(), multisig);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, owner));
        court.setTerms(1, 1, 0, 1);
    }

    function _file() internal returns (uint256 c) {
        vm.prank(claimant);
        c = court.file(id, 50 ether, "ipfs://evidence");
    }
}
