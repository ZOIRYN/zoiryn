// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {Guarded} from "./Guarded.sol";

interface IArchiveCourt {
    function exists(uint256 id) external view returns (bool);
    function parties(uint256 id) external view returns (address keeper, address agent, bool deceased);
    function keeperOf(uint256 id) external view returns (address);
    function heirOf(uint256 id) external view returns (address);
    function isDeceased(uint256 id) external view returns (bool);
}

interface IBondCourt {
    function bonds(uint256 id) external view returns (uint128 held, uint128 releasing, uint64 releaseAt);
    function openClaimed(uint256 id) external view returns (uint256);
    function slash(uint256 id, uint256 amount, address to, bytes32 caseRef) external;
    function hold(uint256 id, uint256 claimed) external;
    function unhold(uint256 id, uint256 claimed) external;
}

interface ILedgerCourt {
    function isClerk(address who) external view returns (bool);
    function appealable(uint256 id, uint256 index) external view returns (bool);
    function strike(uint256 id, uint256 index, uint256 caseId) external;
}

/// @title ZoirynCourt
/// @notice Plate VII, "judged". The court hears two kinds of case.
///         A claim: anyone hurt by an agent files with a deposit and the evidence. If it is
///         upheld, the agent's bond is cut and paid to the claimant.
///         An appeal: a keeper who thinks a weekly grade is wrong contests it within the
///         ledger's appeal window. If it is upheld, the grade is struck from the record.
///
///         Every juror who staked $ZOIRYN before the case was filed may vote with their
///         full stake; there is no seat limit, so nobody can crowd honest jurors out.
///         Ballots are sealed: each juror commits a hash while voting is open and opens it
///         afterwards. Jurors who end up against the majority, or who seal and never open,
///         lose a tenth of their ballot's weight to those who earned it. That tenth is
///         reserved when the ballot is sealed, so it is always there to pay; a juror can
///         therefore hold about ten unsettled ballots at once.
///
///         Several claims against one agent share its bond: an upheld claim is paid in
///         proportion to everything claimed against the agent while it was open, so filing
///         first (or filing a friendly claim) gains nothing over a genuine victim.
/// @dev    Ruling is O(1): it fixes the outcome and the pool from totals. Each juror is
///         then settled on their own (`settle`, callable by anyone), which applies their cut
///         or pays their share and releases their lock.
contract ZoirynCourt is Guarded, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Upheld,
        Rejected,
        Dismissed
    }

    enum Kind {
        Claim,
        Appeal
    }

    struct Case {
        uint256 agentId;
        address claimant;
        uint128 amount;       // bond the claimant asks to have cut (0 for an appeal)
        uint128 deposit;
        uint64 openedAt;
        uint64 voteEnd;       // sealed ballots are accepted until here
        Status status;
        uint128 forWeight;    // opened ballots only
        uint128 againstWeight;
        uint128 pool;         // forfeits shared by the jurors who earned them
        uint128 paid;         // bond actually cut (capped by what was held)
        uint128 quorum;       // sealed weight a ruling needs, fixed when the case is filed
        string evidence;
        string response;
        uint64 revealEnd;     // sealed ballots must be opened before this
        Kind kind;
        uint32 entryIndex;    // appeals: the ledger entry under appeal
        uint32 sealedCount;
        uint128 sealedWeight;
        uint128 minVote;      // smallest ballot weight, fixed when the case is filed
    }

    struct Juror {
        uint128 stake;
        uint64 stakedAt;      // last time stake was added
        uint32 pending;       // ballots not yet settled; cannot leave while > 0
        uint128 leaving;
        uint64 leaveAt;
        uint128 reserved;     // a tenth of the weight of every unsettled ballot
    }

    struct Ballot {
        bytes32 commit;
        bool revealed;
        bool uphold;
        bool settled;
        uint128 weight;
    }

    uint64 public constant VOTE_PERIOD = 3 days;
    uint64 public constant REVEAL_PERIOD = 2 days;
    uint64 public constant LEAVE_DELAY = 7 days;
    uint256 public constant CUT_BPS = 1000; // 10% of ballot weight
    /// share of the deposit paid to the keeper when a claim ends without a decision,
    /// for the time the bond was frozen
    uint256 public constant DISMISS_FEE_BPS = 2000;

    IERC20 public token;
    IArchiveCourt public immutable archive;
    IBondCourt public immutable bond;
    ILedgerCourt public immutable ledger;

    uint128 public claimDeposit;
    uint128 public quorumFloor;   // minimum sealed weight for a ruling
    uint16 public quorumBps;      // ...or this share of all jury stake, whichever is larger
    uint128 public minVoteStake;  // smallest ballot weight that may sit on a case
    uint256 public caseCount;
    uint256 public totalStaked;

    mapping(uint256 => Case) public cases;
    mapping(uint256 => address[]) private _voters;
    mapping(uint256 => mapping(address => Ballot)) public ballots;
    mapping(address => Juror) public jurors;
    /// an entry can be appealed once (again only if the appeal ended without a decision)
    mapping(uint256 agentId => mapping(uint256 index => bool)) public appealed;
    /// payouts that could not be pushed (e.g. a blocked recipient), claimable with withdrawCredit
    mapping(address => uint256) public credit;
    uint256 public totalCredit;
    /// keeper, agent wallet and heir when the case was filed (they stay barred even if they change)
    mapping(uint256 caseId => address[3]) private _partiesAt;

    event TokenSet(address token);
    event TermsSet(uint256 claimDeposit, uint256 quorumFloor, uint256 quorumBps, uint256 minVoteStake);
    event Staked(address indexed juror, uint256 amount, uint256 stake);
    event LeaveRequested(address indexed juror, uint256 amount, uint64 leaveAt);
    event Left(address indexed juror, uint256 amount);
    event Filed(uint256 indexed caseId, uint256 indexed agentId, address indexed claimant, uint256 amount, string evidence);
    event Appealed(uint256 indexed caseId, uint256 indexed agentId, uint256 entryIndex);
    event Answered(uint256 indexed caseId, string response);
    event Sealed(uint256 indexed caseId, address indexed juror, uint256 weight);
    event Voted(uint256 indexed caseId, address indexed juror, bool uphold, uint256 weight);
    event Ruled(uint256 indexed caseId, Status status, uint256 forWeight, uint256 againstWeight, uint256 paid);
    event JurorCut(uint256 indexed caseId, address indexed juror, uint256 amount);
    event Rewarded(uint256 indexed caseId, address indexed juror, uint256 amount);
    event Credited(address indexed to, uint256 amount);

    error TokenAlreadySet();
    error TermsNotSet();
    error BadTerms();
    error Interested();
    error StakeTooSmall();
    error ZeroAddress();
    error TokenNotSet();
    error Unknown();
    error ZeroAmount();
    error NotOpen();
    error VotingOver();
    error VotingOpen();
    error RevealClosed();
    error AlreadyVoted();
    error BadReveal();
    error NoWeight();
    error NotKeeper();
    error NotAnswerer();
    error NotAppealable();
    error NotRuled();
    error Locked();
    error NotReady();
    error TooMuch();
    error NothingToClaim();
    error TooManyBallots();
    error TransferShort();

    constructor(address archive_, address bond_, address ledger_, address owner_) Ownable(owner_) {
        archive = IArchiveCourt(archive_);
        bond = IBondCourt(bond_);
        ledger = ILedgerCourt(ledger_);
    }

    // ---------------------------------------------------------------- admin

    function setToken(address token_) external onlyOwner {
        if (address(token) != address(0)) revert TokenAlreadySet();
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
        emit TokenSet(token_);
    }

    /// @notice Terms apply to cases filed afterwards; an open case keeps the quorum and minimum it was filed with.
    function setTerms(uint128 claimDeposit_, uint128 quorumFloor_, uint16 quorumBps_, uint128 minVoteStake_) external onlyOwner {
        if (claimDeposit_ == 0 || quorumFloor_ == 0 || minVoteStake_ == 0 || quorumBps_ > 5_000) revert BadTerms();
        claimDeposit = claimDeposit_;
        quorumFloor = quorumFloor_;
        quorumBps = quorumBps_;
        minVoteStake = minVoteStake_;
        emit TermsSet(claimDeposit_, quorumFloor_, quorumBps_, minVoteStake_);
    }

    /// @notice The quorum a case filed right now would need.
    function currentQuorum() public view returns (uint128) {
        uint256 share = (totalStaked * quorumBps) / 10_000;
        return share > quorumFloor ? SafeCast.toUint128(share) : quorumFloor;
    }

    // ---------------------------------------------------------------- payouts

    /// pays now if it can, otherwise records a credit; a blocked recipient never blocks the court
    function _pay(address to, uint256 amount) internal {
        if (amount == 0) return;
        if (!token.trySafeTransfer(to, amount)) {
            credit[to] += amount;
            totalCredit += amount;
            emit Credited(to, amount);
        }
    }

    /// takes exactly `amount` in; a token that charges a fee on transfer is refused
    function _take(address from, uint256 amount) internal {
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(from, address(this), amount);
        if (token.balanceOf(address(this)) - before != amount) revert TransferShort();
    }

    function withdrawCredit() external nonReentrant {
        uint256 amount = credit[msg.sender];
        if (amount == 0) revert NothingToClaim();
        credit[msg.sender] = 0;
        totalCredit -= amount;
        token.safeTransfer(msg.sender, amount);
    }

    // ---------------------------------------------------------------- jurors

    function stake(uint256 amount) external nonReentrant whenNotPaused {
        if (address(token) == address(0)) revert TokenNotSet();
        if (amount == 0) revert ZeroAmount();
        _take(msg.sender, amount);
        Juror storage j = jurors[msg.sender];
        j.stake += SafeCast.toUint128(amount);
        j.stakedAt = uint64(block.timestamp);
        totalStaked += amount;
        emit Staked(msg.sender, amount, j.stake);
    }

    function requestLeave(uint256 amount) external {
        Juror storage j = jurors[msg.sender];
        if (amount == 0) revert ZeroAmount();
        if (amount > j.stake) revert TooMuch();
        j.leaving = SafeCast.toUint128(amount);
        j.leaveAt = uint64(block.timestamp) + LEAVE_DELAY;
        emit LeaveRequested(msg.sender, amount, j.leaveAt);
    }

    function leave() external nonReentrant {
        Juror storage j = jurors[msg.sender];
        if (j.leaving == 0 || block.timestamp < j.leaveAt) revert NotReady();
        if (j.pending > 0) revert Locked();
        uint256 amount = j.leaving > j.stake ? j.stake : j.leaving;
        j.stake -= uint128(amount);
        j.leaving = 0;
        j.leaveAt = 0;
        totalStaked -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Left(msg.sender, amount);
    }

    /// @notice The share of a ballot that is at risk: a tenth of its weight, rounded up.
    function cutOf(uint256 weight) public pure returns (uint128) {
        return SafeCast.toUint128((weight * CUT_BPS + 9_999) / 10_000);
    }

    // ---------------------------------------------------------------- cases

    function _open(uint256 agentId, Kind kind, uint128 amount, string calldata evidence) internal returns (uint256 id) {
        if (address(token) == address(0)) revert TokenNotSet();
        if (claimDeposit == 0 || quorumFloor == 0) revert TermsNotSet();
        _take(msg.sender, claimDeposit);

        id = ++caseCount;
        Case storage c = cases[id];
        c.agentId = agentId;
        c.claimant = msg.sender;
        c.amount = amount;
        c.deposit = claimDeposit;
        c.openedAt = uint64(block.timestamp);
        c.voteEnd = uint64(block.timestamp) + VOTE_PERIOD;
        c.revealEnd = c.voteEnd + REVEAL_PERIOD;
        c.status = Status.Open;
        c.kind = kind;
        c.quorum = currentQuorum();
        c.minVote = minVoteStake;
        c.evidence = evidence;
        (address keeper, address agent,) = archive.parties(agentId);
        _partiesAt[id] = [keeper, agent, archive.heirOf(agentId)];
        emit Filed(id, agentId, msg.sender, amount, evidence);
    }

    function _isParty(uint256 agentId, address who) internal view returns (bool) {
        (address keeper, address agent,) = archive.parties(agentId);
        return who == keeper || who == agent || who == archive.heirOf(agentId);
    }

    /// @notice A claim against an agent's conduct. Freezes its bond until ruled. The agent's
    ///         own keeper, wallet and heir cannot file (a keeper could otherwise skip the
    ///         release delay by having its bond "slashed" to itself).
    function file(uint256 agentId, uint128 amount, string calldata evidence) external nonReentrant whenNotPaused returns (uint256 id) {
        if (!archive.exists(agentId)) revert Unknown();
        if (amount == 0) revert ZeroAmount();
        if (_isParty(agentId, msg.sender)) revert Interested();
        id = _open(agentId, Kind.Claim, amount, evidence);
        bond.hold(agentId, amount);
    }

    /// @notice The keeper contests a weekly grade within the ledger's appeal window.
    function appeal(uint256 agentId, uint32 entryIndex, string calldata evidence) external nonReentrant whenNotPaused returns (uint256 id) {
        if (archive.keeperOf(agentId) != msg.sender) revert NotKeeper();
        if (appealed[agentId][entryIndex] || !ledger.appealable(agentId, entryIndex)) revert NotAppealable();
        appealed[agentId][entryIndex] = true;
        id = _open(agentId, Kind.Appeal, 0, evidence);
        cases[id].entryIndex = entryIndex;
        emit Appealed(id, agentId, entryIndex);
    }

    /// @notice The other side answers on the record: the keeper for a claim, a clerk for an appeal.
    function answer(uint256 caseId, string calldata response) external {
        Case storage c = cases[caseId];
        if (c.status != Status.Open) revert NotOpen();
        bool ok = c.kind == Kind.Claim ? archive.keeperOf(c.agentId) == msg.sender : ledger.isClerk(msg.sender);
        if (!ok) revert NotAnswerer();
        c.response = response;
        emit Answered(caseId, response);
    }

    /// @notice The hash a juror seals. Keep the salt: it is needed to open the ballot.
    function ballotHash(uint256 caseId, address juror, bool uphold, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(caseId, juror, uphold, salt));
    }

    function commitVote(uint256 caseId, bytes32 commit) external {
        Case storage c = cases[caseId];
        if (c.status != Status.Open) revert NotOpen();
        if (block.timestamp >= c.voteEnd) revert VotingOver();
        if (commit == bytes32(0)) revert BadReveal();
        Ballot storage b = ballots[caseId][msg.sender];
        if (b.commit != bytes32(0)) revert AlreadyVoted();
        // the parties do not judge their own case, then or now; for an appeal, neither does a clerk
        address[3] storage then = _partiesAt[caseId];
        if (
            msg.sender == c.claimant || msg.sender == then[0] || msg.sender == then[1] || msg.sender == then[2]
                || _isParty(c.agentId, msg.sender) || (c.kind == Kind.Appeal && ledger.isClerk(msg.sender))
        ) revert Interested();
        Juror storage j = jurors[msg.sender];
        // only stake that was in place before the case existed counts
        if (j.stake == 0 || j.stakedAt >= c.openedAt) revert NoWeight();
        // every ballot weighs the full stake; its tenth is set aside so the cut is always covered
        uint128 w = j.stake;
        if (w < c.minVote) revert StakeTooSmall();
        if (uint256(j.reserved) + cutOf(w) > w) revert TooManyBallots();

        b.commit = commit;
        b.weight = w;
        _voters[caseId].push(msg.sender);
        c.sealedCount += 1;
        c.sealedWeight += w;
        j.pending += 1;
        j.reserved += cutOf(w);
        emit Sealed(caseId, msg.sender, w);
    }

    function revealVote(uint256 caseId, bool uphold, bytes32 salt) external {
        Case storage c = cases[caseId];
        if (c.status != Status.Open) revert NotOpen();
        if (block.timestamp < c.voteEnd) revert VotingOpen();
        if (block.timestamp >= c.revealEnd) revert RevealClosed();
        Ballot storage b = ballots[caseId][msg.sender];
        if (b.commit == bytes32(0) || b.revealed) revert NothingToClaim();
        if (ballotHash(caseId, msg.sender, uphold, salt) != b.commit) revert BadReveal();
        b.revealed = true;
        b.uphold = uphold;
        if (uphold) c.forWeight += b.weight;
        else c.againstWeight += b.weight;
        emit Voted(caseId, msg.sender, uphold, b.weight);
    }

    /// @notice True when the sealed weight met the quorum and the opened ballots are not tied.
    ///         Quorum counts sealed weight, so withholding a ballot cannot force a dismissal.
    function _decided(Case storage c) internal view returns (bool) {
        return c.sealedWeight >= c.quorum && c.forWeight != c.againstWeight;
    }

    function rule(uint256 caseId) external nonReentrant {
        Case storage c = cases[caseId];
        if (c.status != Status.Open) revert NotOpen();
        if (block.timestamp < c.revealEnd) revert VotingOpen();

        uint256 opened = uint256(c.forWeight) + c.againstWeight;
        uint256 unopened = uint256(c.sealedWeight) - opened;
        bool decided = _decided(c);
        bool upheld = c.forWeight > c.againstWeight;
        uint256 losing = decided ? (upheld ? c.againstWeight : c.forWeight) : 0;
        // the forfeits, from totals; each juror's own cut is rounded up, so the cuts always cover this
        uint256 pool = ((unopened + losing) * CUT_BPS) / 10_000;
        // an upheld claim takes its share of the bond against everything claimed while it was open
        uint256 share;
        if (c.kind == Kind.Claim) {
            if (decided && upheld) {
                (uint128 held,,) = bond.bonds(c.agentId);
                uint256 claimed = bond.openClaimed(c.agentId);
                share = claimed > 0 ? (uint256(held) * c.amount) / claimed : 0;
                if (share > c.amount) share = c.amount;
            }
            bond.unhold(c.agentId, c.amount);
        }

        if (!decided) {
            c.status = Status.Dismissed;
            if (c.kind == Kind.Claim) {
                // whoever owns the bond is paid for the time it was frozen, so an idle claim is never free
                uint256 fee = (uint256(c.deposit) * DISMISS_FEE_BPS) / 10_000;
                _pay(archive.isDeceased(c.agentId) ? archive.heirOf(c.agentId) : archive.keeperOf(c.agentId), fee);
                _pay(c.claimant, c.deposit - fee);
            } else {
                _pay(c.claimant, c.deposit);
                appealed[c.agentId][c.entryIndex] = false; // the keeper may try again within the window
            }
            // with nobody who opened a ballot to share them, forfeits go to the claimant
            if (opened == 0) {
                _pay(c.claimant, pool);
                pool = 0;
            }
        } else if (upheld) {
            c.status = Status.Upheld;
            _pay(c.claimant, c.deposit);
            if (c.kind == Kind.Claim) {
                // the cut comes to the court, which pays the claimant (or credits them), so it cannot be lost
                if (share > 0) {
                    try bond.slash(c.agentId, share, address(this), bytes32(caseId)) {
                        c.paid = SafeCast.toUint128(share);
                        _pay(c.claimant, share);
                    } catch {}
                }
            } else {
                try ledger.strike(c.agentId, c.entryIndex, caseId) {} catch {}
            }
        } else {
            c.status = Status.Rejected;
            pool += c.deposit; // a rejected case's deposit goes to the jurors who heard it
        }
        c.pool = SafeCast.toUint128(pool);
        emit Ruled(caseId, c.status, c.forWeight, c.againstWeight, c.paid);
    }

    /// @notice Settle one juror's ballot after the ruling: apply their cut, or pay their share
    ///         of the pool, and release their lock. Anyone may call it for anyone.
    function settle(uint256 caseId, address juror) public nonReentrant {
        Case storage c = cases[caseId];
        if (c.status == Status.Open || c.status == Status.None) revert NotRuled();
        Ballot storage b = ballots[caseId][juror];
        if (b.commit == bytes32(0) || b.settled) revert NothingToClaim();
        b.settled = true;

        Juror storage j = jurors[juror];
        uint128 atRisk = cutOf(b.weight);
        j.reserved -= atRisk;
        j.pending -= 1;

        bool decided = c.status != Status.Dismissed;
        bool upheld = c.status == Status.Upheld;
        if (!b.revealed || (decided && b.uphold != upheld)) {
            // sealed and never opened, or opened against the majority
            j.stake -= atRisk;
            totalStaked -= atRisk;
            emit JurorCut(caseId, juror, atRisk);
            return;
        }
        // with the majority, or opened in a dismissed case: a share of the pool by weight
        uint256 base = decided ? (upheld ? c.forWeight : c.againstWeight) : uint256(c.forWeight) + c.againstWeight;
        uint256 share = (uint256(c.pool) * b.weight) / base;
        _pay(juror, share);
        emit Rewarded(caseId, juror, share);
    }

    /// @notice A juror settles their own ballot (and collects any reward).
    function collect(uint256 caseId) external {
        settle(caseId, msg.sender);
    }

    function votersOf(uint256 caseId) external view returns (address[] memory) {
        return _voters[caseId];
    }

    function caseInfo(uint256 caseId) external view returns (Case memory) {
        return cases[caseId];
    }
}
