// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {ZoirynArchive} from "../src/ZoirynArchive.sol";
import {ZoirynBond} from "../src/ZoirynBond.sol";
import {ZoirynLedger} from "../src/ZoirynLedger.sol";
import {ZoirynWorks} from "../src/ZoirynWorks.sol";
import {ZoirynArena} from "../src/ZoirynArena.sol";
import {ZoirynCourt} from "../src/ZoirynCourt.sol";
import {Guarded} from "../src/Guarded.sol";

/// Deploys the whole archive and wires it together. The same script serves every network:
///   Robinhood Chain (4663, gas in ETH):  --rpc-url https://rpc.mainnet.chain.robinhood.com
///   Elysium (99901, gas in HYPE):        --rpc-url https://rpc.elysium.kinetiq.xyz
/// The OWNER signs in their own terminal:
///   CLERK=0x... forge script script/Deploy.s.sol --rpc-url <network rpc> --broadcast --interactives 1
/// CLERK is the wallet the clerk service signs ledger entries and arena outcomes with.
contract Deploy is Script {
    function run() external {
        address clerk = vm.envOr("CLERK", address(0));
        vm.startBroadcast();
        address owner = msg.sender;

        ZoirynArchive archive = new ZoirynArchive();
        ZoirynBond bond = new ZoirynBond(address(archive), owner);
        ZoirynLedger ledger = new ZoirynLedger(address(archive), owner);
        ZoirynWorks works = new ZoirynWorks(address(archive));
        ZoirynArena arena = new ZoirynArena(address(archive), owner);
        ZoirynCourt court = new ZoirynCourt(address(archive), address(bond), address(ledger), owner);

        bond.setCourt(address(court));
        ledger.setCourt(address(court));
        if (clerk != address(0)) {
            ledger.setClerk(clerk, true);
            arena.setClerk(clerk);
            arena.setHost(clerk);
        }
        vm.stopBroadcast();

        console.log("NEXT_PUBLIC_ARCHIVE_ADDRESS=%s", address(archive));
        console.log("NEXT_PUBLIC_BOND_ADDRESS=%s", address(bond));
        console.log("NEXT_PUBLIC_LEDGER_ADDRESS=%s", address(ledger));
        console.log("NEXT_PUBLIC_WORKS_ADDRESS=%s", address(works));
        console.log("NEXT_PUBLIC_ARENA_ADDRESS=%s", address(arena));
        console.log("NEXT_PUBLIC_COURT_ADDRESS=%s", address(court));
    }
}

/// Once $ZOIRYN is launched: point Bond, Arena and Court at it (one time each)
/// and set the court's terms.
///   TOKEN=0x... BOND=0x... ARENA=0x... COURT=0x... CLAIM_DEPOSIT=1000 QUORUM=100000 QUORUM_BPS=2000 MIN_VOTE=1000 \
///   forge script script/Deploy.s.sol:SetToken --rpc-url ... --broadcast --interactives 1
contract SetToken is Script {
    function run() external {
        address token = vm.envAddress("TOKEN");
        uint256 deposit = vm.envOr("CLAIM_DEPOSIT", uint256(1000)) * 1e18;
        uint256 quorum = vm.envOr("QUORUM", uint256(100_000)) * 1e18;
        uint256 quorumBps = vm.envOr("QUORUM_BPS", uint256(2000));
        uint256 minVote = vm.envOr("MIN_VOTE", uint256(1000)) * 1e18;
        vm.startBroadcast();
        ZoirynBond(vm.envAddress("BOND")).setToken(token);
        ZoirynArena(vm.envAddress("ARENA")).setToken(token);
        ZoirynCourt court = ZoirynCourt(vm.envAddress("COURT"));
        court.setToken(token);
        court.setTerms(uint128(deposit), uint128(quorum), uint16(quorumBps), uint128(minVote));
        vm.stopBroadcast();
    }
}

/// Name the guardian who may pause in an emergency (Bond, Ledger, Arena, Court).
/// Signed by the current owner, the main wallet. Run once after SetToken.
///   GUARDIAN=0x<guardian> BOND=0x... LEDGER=0x... ARENA=0x... COURT=0x... ///   forge script script/Deploy.s.sol:SetGuardian --rpc-url ... --broadcast --interactives 1
contract SetGuardian is Script {
    function run() external {
        address guardian = vm.envAddress("GUARDIAN");
        address[4] memory owned = _owned();
        vm.startBroadcast();
        for (uint256 i; i < owned.length; i++) Guarded(owned[i]).setGuardian(guardian);
        vm.stopBroadcast();
    }
}

/// Optional, any time later: move ownership of Bond, Ledger, Arena and Court from the main
/// wallet to a multisig. Ownership moves in two steps: the multisig must then call
/// acceptOwnership() on all four; until it does, the main wallet stays owner.
///   SAFE=0x<multisig> BOND=0x... LEDGER=0x... ARENA=0x... COURT=0x... ///   forge script script/Deploy.s.sol:MoveToSafe --rpc-url ... --broadcast --interactives 1
contract MoveToSafe is Script {
    function run() external {
        address safe = vm.envAddress("SAFE");
        address[4] memory owned = _owned();
        vm.startBroadcast();
        for (uint256 i; i < owned.length; i++) Guarded(owned[i]).transferOwnership(safe);
        vm.stopBroadcast();
    }
}

function _owned() view returns (address[4] memory) {
    Vm vm_ = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    return [vm_.envAddress("BOND"), vm_.envAddress("LEDGER"), vm_.envAddress("ARENA"), vm_.envAddress("COURT")];
}
