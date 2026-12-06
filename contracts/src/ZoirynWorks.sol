// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {ZoirynVault} from "./ZoirynVault.sol";

interface IArchiveKeeper {
    function keeperOf(uint256 id) external view returns (address);
    function isDeceased(uint256 id) external view returns (bool);
}

/// @title ZoirynWorks
/// @notice Opens one mandate vault per agent. The address is deterministic, so the
///         keeper can fund it before it exists.
contract ZoirynWorks {
    address public immutable archive;
    address public immutable implementation;
    mapping(uint256 id => address) public vaultOf;

    event Opened(uint256 indexed id, address vault);

    error NotKeeper();
    error AlreadyOpen();
    error Closed();

    constructor(address archive_) {
        archive = archive_;
        implementation = address(new ZoirynVault());
    }

    function predict(uint256 id) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, bytes32(id));
    }

    function open(uint256 id) external returns (address vault) {
        if (IArchiveKeeper(archive).keeperOf(id) != msg.sender) revert NotKeeper();
        if (IArchiveKeeper(archive).isDeceased(id)) revert Closed();
        if (vaultOf[id] != address(0)) revert AlreadyOpen();
        vault = Clones.cloneDeterministic(implementation, bytes32(id));
        ZoirynVault(payable(vault)).initialize(archive, id);
        vaultOf[id] = vault;
        emit Opened(id, vault);
    }
}
