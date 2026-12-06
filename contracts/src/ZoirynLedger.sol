// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Guarded} from "./Guarded.sol";

interface IArchiveLite {
    function exists(uint256 id) external view returns (bool);
}

/// @title ZoirynLedger
/// @notice The report card. A clerk (an off-chain reader that watches each agent's wallet)
///         files a dated entry per agent: how many actions it took through its vault, how
///         many claims against it were upheld (these can come from acts outside the vault,
///         so they are not bounded by actions), and the resulting score. Each entry carries
///         the hash of the evidence bundle so anyone can re-check the arithmetic.
/// @dev    A keeper who thinks a grade is wrong can appeal it in the court within
///         APPEAL_WINDOW. If the jury agrees, the court strikes the entry: it stays on the
///         record, marked struck, and no longer counts as the agent's latest grade.
contract ZoirynLedger is Guarded {
    struct Entry {
        uint64 at;
        uint32 actions;
        uint32 breaches;
        uint16 score;          // 0..1000
        bytes32 evidence;      // packed period + keccak of the evidence bundle
        bool struck;           // set by the court when an appeal is upheld
    }

    uint16 public constant MAX_SCORE = 1000;
    uint64 public constant APPEAL_WINDOW = 7 days;

    IArchiveLite public immutable archive;
    address public court;
    mapping(address => bool) public isClerk;
    mapping(uint256 id => Entry[]) private _entries;

    event ClerkSet(address indexed clerk, bool allowed);
    event CourtSet(address court);
    event Filed(uint256 indexed id, uint256 indexed index, uint32 actions, uint32 breaches, uint16 score, bytes32 evidence);
    event Struck(uint256 indexed id, uint256 indexed index, uint256 caseId);

    error NotClerk();
    error NotCourt();
    error Unknown();
    error BadScore();
    error CourtAlreadySet();
    error ZeroAddress();

    constructor(address archive_, address owner_) Ownable(owner_) {
        archive = IArchiveLite(archive_);
    }

    function setClerk(address clerk, bool allowed) external onlyOwner {
        isClerk[clerk] = allowed;
        emit ClerkSet(clerk, allowed);
    }

    /// @notice One-time: the court that hears appeals against grades.
    function setCourt(address court_) external onlyOwner {
        if (court != address(0)) revert CourtAlreadySet();
        if (court_ == address(0)) revert ZeroAddress();
        court = court_;
        emit CourtSet(court_);
    }

    function file(uint256 id, uint32 actions, uint32 breaches, uint16 score, bytes32 evidence) external whenNotPaused {
        if (!isClerk[msg.sender]) revert NotClerk();
        if (!archive.exists(id)) revert Unknown();
        if (score > MAX_SCORE) revert BadScore();
        _entries[id].push(Entry(uint64(block.timestamp), actions, breaches, score, evidence, false));
        emit Filed(id, _entries[id].length - 1, actions, breaches, score, evidence);
    }

    /// @notice True while an entry can still be appealed.
    function appealable(uint256 id, uint256 index) external view returns (bool) {
        if (index >= _entries[id].length) return false;
        Entry storage e = _entries[id][index];
        return !e.struck && block.timestamp <= uint256(e.at) + APPEAL_WINDOW;
    }

    function strike(uint256 id, uint256 index, uint256 caseId) external {
        if (msg.sender != court) revert NotCourt();
        if (index >= _entries[id].length) revert Unknown();
        _entries[id][index].struck = true;
        emit Struck(id, index, caseId);
    }

    function entryCount(uint256 id) external view returns (uint256) {
        return _entries[id].length;
    }

    function entry(uint256 id, uint256 index) external view returns (Entry memory) {
        return _entries[id][index];
    }

    /// @notice The most recent entry that has not been struck (empty if none).
    function latest(uint256 id) external view returns (Entry memory e) {
        Entry[] storage list = _entries[id];
        for (uint256 i = list.length; i > 0; i--) {
            if (!list[i - 1].struck) return list[i - 1];
        }
    }
}
