// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Zoiryn", "ZOIRYN") {}
    function mint(address to, uint256 a) external { _mint(to, a); }
}

contract ZoirynTest is Test {
    ZoirynArchive archive;
    ZoirynBond bond;
    ZoirynLedger ledger;
    MockToken tok;

    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    address agent = makeAddr("agent");
    address heir = makeAddr("heir");
    address court = makeAddr("court");
    address victim = makeAddr("victim");
    address clerk = makeAddr("clerk");
    address stranger = makeAddr("stranger");

    function setUp() public {
        archive = new ZoirynArchive();
        bond = new ZoirynBond(address(archive), owner);
        ledger = new ZoirynLedger(address(archive), owner);
        tok = new MockToken();
        vm.startPrank(owner);
        bond.setToken(address(tok));
        bond.setCourt(court);
        ledger.setClerk(clerk, true);
        vm.stopPrank();
        tok.mint(keeper, 1_000 ether);
        vm.prank(keeper);
        tok.approve(address(bond), type(uint256).max);
    }

    function _born() internal returns (uint256 id) {
        vm.prank(keeper);
        id = archive.birth(agent, heir, 30, "ipfs://sheet");
    }

    // ------------------------------------------------------------ archive

    function test_birth_files_specimen() public {
        uint256 id = _born();
        assertEq(id, 1);
        ZoirynArchive.Specimen memory s = archive.specimen(id);
        assertEq(s.keeper, keeper);
        assertEq(s.agent, agent);
        assertEq(s.heir, heir);
        assertEq(s.willDays, 30);
        assertEq(archive.idOfAgent(agent), 0); // not until the agent confirms
        assertFalse(s.confirmed);
    }

    function test_birth_rejects_confirmed_agent_and_bad_will() public {
        uint256 id = _born();
        // a squatter can file someone else's agent, but it never counts until the agent confirms
        vm.prank(stranger);
        uint256 squat = archive.birth(agent, stranger, 30, "");
        vm.prank(agent);
        archive.confirm(id);
        assertEq(archive.idOfAgent(agent), id);
        vm.prank(agent);
        vm.expectRevert(ZoirynArchive.AgentTaken.selector);
        archive.confirm(squat);
        vm.prank(stranger);
        vm.expectRevert(ZoirynArchive.AgentTaken.selector);
        archive.birth(agent, heir, 30, "");
        vm.expectRevert(ZoirynArchive.BadWill.selector);
        archive.birth(makeAddr("a2"), heir, 3, "");
    }

    function test_keeper_rotates_agent_key() public {
        uint256 id = _born();
        vm.prank(agent);
        archive.confirm(id);
        address fresh = makeAddr("fresh");
        vm.prank(keeper);
        archive.setAgent(id, fresh);
        assertFalse(archive.isConfirmed(id));
        assertEq(archive.idOfAgent(agent), 0);
        vm.prank(fresh);
        archive.confirm(id);
        assertEq(archive.idOfAgent(fresh), id);
    }

    function test_court_can_be_set_once() public {
        vm.prank(owner);
        vm.expectRevert(ZoirynBond.CourtAlreadySet.selector);
        bond.setCourt(owner);
    }

    function test_heartbeat_only_agent_or_keeper() public {
        uint256 id = _born();
        vm.warp(block.timestamp + 10 days);
        vm.prank(agent);
        archive.heartbeat(id);
        assertEq(archive.specimen(id).lastSeen, block.timestamp);
        vm.prank(stranger);
        vm.expectRevert(ZoirynArchive.NotKeeperOrAgent.selector);
        archive.heartbeat(id);
    }

    function test_declare_deceased_after_silence_only() public {
        uint256 id = _born();
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert(ZoirynArchive.StillAlive.selector);
        archive.declareDeceased(id);
        vm.warp(block.timestamp + 1);
        archive.declareDeceased(id);
        assertTrue(archive.isDeceased(id));
        vm.prank(agent);
        vm.expectRevert(ZoirynArchive.IsDeceased.selector);
        archive.heartbeat(id);
    }

    // ------------------------------------------------------------ bond

    function test_post_and_delayed_release() public {
        uint256 id = _born();
        vm.prank(keeper);
        bond.post(id, 100 ether);
        (uint128 held,,) = bond.bonds(id);
        assertEq(held, 100 ether);

        vm.prank(keeper);
        bond.requestRelease(id, 40 ether);
        vm.prank(keeper);
        vm.expectRevert(ZoirynBond.NotReady.selector);
        bond.withdraw(id);

        vm.warp(block.timestamp + 7 days);
        vm.prank(keeper);
        bond.withdraw(id);
        (held,,) = bond.bonds(id);
        assertEq(held, 60 ether);
        assertEq(tok.balanceOf(keeper), 940 ether);
        assertEq(bond.totalHeld(), 60 ether);
    }

    function test_slash_pays_victim_and_trims_release() public {
        uint256 id = _born();
        vm.prank(keeper);
        bond.post(id, 100 ether);
        vm.prank(keeper);
        bond.requestRelease(id, 100 ether);

        vm.prank(stranger);
        vm.expectRevert(ZoirynBond.NotCourt.selector);
        bond.slash(id, 10 ether, victim, bytes32("case-1"));

        vm.prank(court);
        bond.slash(id, 70 ether, victim, bytes32("case-1"));
        assertEq(tok.balanceOf(victim), 70 ether);
        (uint128 held, uint128 releasing,) = bond.bonds(id);
        assertEq(held, 30 ether);
        assertEq(releasing, 30 ether);

        vm.warp(block.timestamp + 7 days);
        vm.prank(keeper);
        bond.withdraw(id);
        assertEq(tok.balanceOf(keeper), 930 ether);
    }

    function test_heir_inherits_and_keeper_is_locked_out() public {
        uint256 id = _born();
        vm.prank(keeper);
        bond.post(id, 50 ether);
        vm.prank(keeper);
        bond.requestRelease(id, 50 ether);

        vm.warp(block.timestamp + 31 days);
        archive.declareDeceased(id);

        vm.prank(keeper);
        vm.expectRevert(ZoirynBond.Deceased.selector);
        bond.withdraw(id);

        vm.prank(stranger);
        vm.expectRevert(ZoirynBond.NotHeir.selector);
        bond.inherit(id);

        vm.prank(heir);
        bond.inherit(id);
        assertEq(tok.balanceOf(heir), 50 ether);
        assertEq(bond.totalHeld(), 0);
    }

    function test_token_set_once() public {
        vm.prank(owner);
        vm.expectRevert(ZoirynBond.TokenAlreadySet.selector);
        bond.setToken(address(0xBEEF));
    }

    // ------------------------------------------------------------ ledger

    function test_clerk_files_entries() public {
        uint256 id = _born();
        vm.prank(stranger);
        vm.expectRevert(ZoirynLedger.NotClerk.selector);
        ledger.file(id, 10, 1, 900, bytes32(0));

        vm.prank(clerk);
        ledger.file(id, 10, 1, 900, keccak256("bundle"));
        assertEq(ledger.entryCount(id), 1);
        assertEq(ledger.latest(id).score, 900);

        vm.prank(clerk);
        ledger.file(id, 0, 2, 500, bytes32(0)); // breaches can exceed vault actions
        assertEq(ledger.latest(id).breaches, 2);
        vm.prank(clerk);
        vm.expectRevert(ZoirynLedger.BadScore.selector);
        ledger.file(id, 1, 0, 1001, bytes32(0));
    }

    function testFuzz_slash_never_exceeds_held(uint96 posted, uint96 cut) public {
        posted = uint96(bound(posted, 1, 1_000 ether));
        uint256 id = _born();
        vm.prank(keeper);
        bond.post(id, posted);
        vm.prank(court);
        if (cut == 0) {
            vm.expectRevert(ZoirynBond.ZeroAmount.selector);
        } else if (cut > posted) {
            vm.expectRevert(ZoirynBond.TooMuch.selector);
        }
        bond.slash(id, cut, victim, bytes32(0));
    }
}
