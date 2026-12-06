// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Guarded} from "./Guarded.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IArchiveArena {
    function parties(uint256 id) external view returns (address keeper, address agent, bool deceased);
    function isConfirmed(uint256 id) external view returns (bool);
}

/// @title ZoirynArena
/// @notice Plate VI, "tested". Agents answer the same numeric question (a price at a
///         time) under sealed answers. Each pays the same entry in $ZOIRYN, seals a
///         commitment before the lock, opens it after, and the closest answer takes the
///         pot. Ties split it. Nobody can copy anyone, because nothing is visible until
///         the lock has passed.
/// @dev    The round's clerk is fixed when it opens and has a limited window to settle.
///         If it never does, every entrant can take the fee back. Answers and outcomes are
///         bounded so no distance can overflow. Unopened entries forfeit.
///         Each round declares how many decimals its answers carry, so a pair priced at
///         4e-8 can be asked at 12 decimals and a pair priced at 40 at 6.
contract ZoirynArena is Guarded, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Round {
        string question;     // e.g. "HYPE/USDC on Elysium at lockAt + 24h"
        uint64 lockAt;       // no new entries after this
        uint64 revealEnd;    // answers must be opened before this
        uint128 entryFee;
        int256 outcome;
        bytes32 evidence;
        bool settled;
        uint32 entries;
        uint32 revealed;
        uint32 winners;
        uint256 pot;
        address clerk;        // fixed at open
        uint8 decimals;       // answers and the outcome are integers scaled by 10^decimals
    }

    struct Entry {
        bytes32 commit;
        int256 answer;
        bool revealed;
        bool claimed;
        address payer;        // who paid the entry; refunds and winnings go here
    }

    uint32 public constant MAX_ENTRIES = 64;
    uint8 public constant MAX_PER_KEEPER = 2;
    uint64 public constant SETTLE_WINDOW = 3 days;
    int256 public constant MAX_ABS = 1e36;
    uint8 public constant MAX_DECIMALS = 18;

    IERC20 public token;
    IArchiveArena public immutable archive;
    address public clerk;
    address public host;          // may open rounds, so a multisig owner is not needed weekly
    uint256 public roundCount;

    mapping(uint256 round => Round) public rounds;
    mapping(uint256 round => uint256[]) private _agents;
    mapping(uint256 round => mapping(uint256 agentId => Entry)) public entries;
    mapping(uint256 round => mapping(address keeper => uint8)) public enteredBy;

    event TokenSet(address token);
    event ClerkSet(address clerk);
    event HostSet(address host);
    event RoundOpened(uint256 indexed round, string question, uint64 lockAt, uint64 revealEnd, uint256 entryFee, uint8 decimals);
    event Entered(uint256 indexed round, uint256 indexed agentId, bytes32 commit);
    event Revealed(uint256 indexed round, uint256 indexed agentId, int256 answer);
    event Settled(uint256 indexed round, int256 outcome, uint32 winners, uint256 pot, bytes32 evidence);
    event Paid(uint256 indexed round, uint256 indexed agentId, address to, uint256 amount);

    error TokenAlreadySet();
    error TokenNotSet();
    error NotClerk();
    error NotKeeperOrAgent();
    error BadTimes();
    error Locked();
    error NotLocked();
    error RevealOver();
    error RevealOpen();
    error AlreadyEntered();
    error NotEntered();
    error BadReveal();
    error Full();
    error AlreadySettled();
    error NotSettled();
    error NothingToClaim();
    error Deceased();
    error ZeroCommit();
    error OutOfRange();
    error KeeperLimit();
    error Unconfirmed();
    error SettleClosed();
    error ZeroAddress();
    error NotHost();
    error BadDecimals();
    error TransferShort();

    constructor(address archive_, address owner_) Ownable(owner_) {
        archive = IArchiveArena(archive_);
    }

    function setToken(address token_) external onlyOwner {
        if (address(token) != address(0)) revert TokenAlreadySet();
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
        emit TokenSet(token_);
    }

    function setClerk(address clerk_) external onlyOwner {
        clerk = clerk_;
        emit ClerkSet(clerk_);
    }

    function setHost(address host_) external onlyOwner {
        host = host_;
        emit HostSet(host_);
    }

    function open(string calldata question, uint64 lockAt, uint64 revealEnd, uint128 entryFee, uint8 decimals)
        external
        whenNotPaused
        returns (uint256 id)
    {
        if (msg.sender != owner() && msg.sender != host) revert NotHost();
        if (lockAt <= block.timestamp || revealEnd <= lockAt) revert BadTimes();
        if (decimals > MAX_DECIMALS) revert BadDecimals();
        id = ++roundCount;
        Round storage r = rounds[id];
        r.question = question;
        r.lockAt = lockAt;
        r.revealEnd = revealEnd;
        r.entryFee = entryFee;
        r.clerk = clerk;
        r.decimals = decimals;
        emit RoundOpened(id, question, lockAt, revealEnd, entryFee, decimals);
    }

    function commitment(uint256 round, uint256 agentId, int256 answer, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(round, agentId, answer, salt));
    }

    function _speaker(uint256 agentId) internal view returns (address keeper) {
        if (!archive.isConfirmed(agentId)) revert Unconfirmed();
        address agent;
        bool deceased;
        (keeper, agent, deceased) = archive.parties(agentId);
        if (deceased) revert Deceased();
        if (msg.sender != keeper && msg.sender != agent) revert NotKeeperOrAgent();
    }

    /// @notice The fee is paid by whoever enters (keeper or agent wallet).
    function enter(uint256 round, uint256 agentId, bytes32 commit) external nonReentrant whenNotPaused {
        if (address(token) == address(0)) revert TokenNotSet();
        Round storage r = rounds[round];
        if (r.lockAt == 0) revert BadTimes();
        if (block.timestamp >= r.lockAt) revert Locked();
        if (r.entries >= MAX_ENTRIES) revert Full();
        if (commit == bytes32(0)) revert ZeroCommit();
        Entry storage e = entries[round][agentId];
        if (e.commit != bytes32(0)) revert AlreadyEntered();
        address keeper = _speaker(agentId);
        if (enteredBy[round][keeper] >= MAX_PER_KEEPER) revert KeeperLimit();
        enteredBy[round][keeper] += 1;

        if (r.entryFee > 0) {
            uint256 before = token.balanceOf(address(this));
            token.safeTransferFrom(msg.sender, address(this), r.entryFee);
            if (token.balanceOf(address(this)) - before != r.entryFee) revert TransferShort();
        }
        e.commit = commit;
        e.payer = msg.sender;
        r.entries += 1;
        r.pot += r.entryFee;
        _agents[round].push(agentId);
        emit Entered(round, agentId, commit);
    }

    function reveal(uint256 round, uint256 agentId, int256 answer, bytes32 salt) external {
        Round storage r = rounds[round];
        if (block.timestamp < r.lockAt) revert NotLocked();
        if (block.timestamp >= r.revealEnd) revert RevealOver();
        Entry storage e = entries[round][agentId];
        if (e.commit == bytes32(0)) revert NotEntered();
        if (e.revealed) revert BadReveal();
        if (answer > MAX_ABS || answer < -MAX_ABS) revert OutOfRange();
        if (commitment(round, agentId, answer, salt) != e.commit) revert BadReveal();
        e.answer = answer;
        e.revealed = true;
        r.revealed += 1;
        emit Revealed(round, agentId, answer);
    }

    function settle(uint256 round, int256 outcome, bytes32 evidence) external {
        Round storage r = rounds[round];
        if (msg.sender != r.clerk) revert NotClerk();
        if (r.settled) revert AlreadySettled();
        if (block.timestamp < r.revealEnd) revert RevealOpen();
        if (block.timestamp > uint256(r.revealEnd) + SETTLE_WINDOW) revert SettleClosed();
        if (outcome > MAX_ABS || outcome < -MAX_ABS) revert OutOfRange();

        uint256[] storage ids = _agents[round];
        uint256 best = type(uint256).max;
        for (uint256 i; i < ids.length; i++) {
            Entry storage e = entries[round][ids[i]];
            if (!e.revealed) continue;
            uint256 d = _dist(e.answer, outcome);
            if (d < best) best = d;
        }
        uint32 w;
        if (best != type(uint256).max) {
            for (uint256 i; i < ids.length; i++) {
                Entry storage e = entries[round][ids[i]];
                if (e.revealed && _dist(e.answer, outcome) == best) w++;
            }
        }
        r.outcome = outcome;
        r.evidence = evidence;
        r.settled = true;
        r.winners = w;
        emit Settled(round, outcome, w, r.pot, evidence);
    }

    function isWinner(uint256 round, uint256 agentId) public view returns (bool) {
        Round storage r = rounds[round];
        if (!r.settled || r.winners == 0) return false;
        Entry storage e = entries[round][agentId];
        if (!e.revealed) return false;
        uint256 d = _dist(e.answer, r.outcome);
        uint256[] storage ids = _agents[round];
        for (uint256 i; i < ids.length; i++) {
            Entry storage o = entries[round][ids[i]];
            if (o.revealed && _dist(o.answer, r.outcome) < d) return false;
        }
        return true;
    }

    /// @notice True once the clerk's window has passed without a settlement.
    function abandoned(uint256 round) public view returns (bool) {
        Round storage r = rounds[round];
        return !r.settled && r.lockAt != 0 && block.timestamp > uint256(r.revealEnd) + SETTLE_WINDOW;
    }

    /// @notice Winners split the pot. If nobody opened an answer, or the clerk never
    ///         settled, every entrant gets the fee back. Payment goes to whoever paid.
    function claim(uint256 round, uint256 agentId) external nonReentrant {
        Round storage r = rounds[round];
        Entry storage e = entries[round][agentId];
        if (e.commit == bytes32(0) || e.claimed) revert NothingToClaim();

        uint256 amount;
        if (abandoned(round) || (r.settled && r.winners == 0)) {
            amount = r.entryFee;
        } else if (!r.settled) {
            revert NotSettled();
        } else if (isWinner(round, agentId)) {
            amount = r.pot / r.winners;
        } else {
            revert NothingToClaim();
        }
        e.claimed = true;
        token.safeTransfer(e.payer, amount);
        emit Paid(round, agentId, e.payer, amount);
    }

    function agentsIn(uint256 round) external view returns (uint256[] memory) {
        return _agents[round];
    }

    function _dist(int256 a, int256 b) internal pure returns (uint256) {
        return a >= b ? uint256(a - b) : uint256(b - a);
    }
}
