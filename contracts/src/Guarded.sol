// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// @title Guarded
/// @notice Ownership in two steps (meant for a multisig) plus an emergency brake.
///         A guardian (a single fast key) or the owner can pause new deposits and new
///         business; only the owner can lift the pause early. A pause can never become
///         permanent: after MAX_PAUSE anyone may lift it, the guardian must wait before
///         pausing again, and ownership cannot be renounced.
abstract contract Guarded is Ownable2Step, Pausable {
    uint64 public constant MAX_PAUSE = 30 days;

    address public guardian;
    uint64 public pausedAt;

    event GuardianSet(address guardian);

    error NotGuardian();
    error GuardianCooldown();
    error PauseNotExpired();
    error CannotRenounce();

    function setGuardian(address guardian_) external onlyOwner {
        guardian = guardian_;
        emit GuardianSet(guardian_);
    }

    function pause() external {
        if (msg.sender == owner()) {
            // the owner may pause at any time
        } else if (msg.sender == guardian) {
            // the guardian cannot chain pauses into a permanent one
            if (pausedAt != 0 && block.timestamp < uint256(pausedAt) + 2 * MAX_PAUSE) revert GuardianCooldown();
        } else {
            revert NotGuardian();
        }
        pausedAt = uint64(block.timestamp);
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Anyone may lift a pause that has lasted longer than MAX_PAUSE.
    function expirePause() external {
        if (block.timestamp <= uint256(pausedAt) + MAX_PAUSE) revert PauseNotExpired();
        _unpause();
    }

    /// @dev A contract without an owner could stay paused forever.
    function renounceOwnership() public view override onlyOwner {
        revert CannotRenounce();
    }
}
