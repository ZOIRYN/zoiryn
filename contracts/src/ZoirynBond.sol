// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Guarded} from "./Guarded.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

interface IZoirynArchive {
    function keeperOf(uint256 id) external view returns (address);
    function exists(uint256 id) external view returns (bool);
    function isDeceased(uint256 id) external view returns (bool);
    function heirOf(uint256 id) external view returns (address);
}

interface ICourtPause {
    function paused() external view returns (bool);
}

/// @title ZoirynBond
/// @notice An agent puts $ZOIRYN on the line before it touches anyone's money.
///         Breaking its declared mandate gets the bond cut and paid to whoever was hurt.
///         Releasing a bond takes a cooling period, and a bond on its way out can still be cut.
/// @dev    The court and the token are each set once and can never be changed, so the
///         owner cannot point slashing at itself. While a claim against an agent is open
///         its bond cannot leave, by release or by inheritance. A pause of this contract
///         stops new bonds only. While the court is paused (and so cannot take new
///         claims), bonds cannot leave either, so nobody can slip out from under a claim
///         that could not be filed.
contract ZoirynBond is Guarded, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Bond {
        uint128 held;          // total held for the agent, pending release included
        uint128 releasing;     // part of `held` that the keeper asked to take back
        uint64 releaseAt;      // when `releasing` can be withdrawn
    }

    uint64 public constant RELEASE_DELAY = 7 days;

    IZoirynArchive public immutable archive;
    IERC20 public token;
    address public court;
    uint256 public totalHeld;

    mapping(uint256 id => Bond) public bonds;
    /// claims against the agent that the court has not ruled on yet
    mapping(uint256 id => uint256) public openCases;
    /// the total those open claims ask for; an upheld claim is paid pro rata against it
    mapping(uint256 id => uint256) public openClaimed;

    event TokenSet(address token);
    event CourtSet(address court);
    event Held(uint256 indexed id, uint256 openCases);
    event Posted(uint256 indexed id, address indexed from, uint256 amount, uint256 held);
    event ReleaseRequested(uint256 indexed id, uint256 amount, uint64 releaseAt);
    event ReleaseCancelled(uint256 indexed id);
    event Released(uint256 indexed id, address indexed to, uint256 amount);
    event Slashed(uint256 indexed id, address indexed to, uint256 amount, bytes32 indexed caseRef);
    event Inherited(uint256 indexed id, address indexed heir, uint256 amount);

    error TokenAlreadySet();
    error CourtAlreadySet();
    error UnderClaim();
    error TokenNotSet();
    error NotCourt();
    error NotKeeper();
    error NotHeir();
    error Unknown();
    error Deceased();
    error Alive();
    error ZeroAmount();
    error TooMuch();
    error NotReady();
    error ZeroAddress();
    error CourtPaused();

    constructor(address archive_, address owner_) Ownable(owner_) {
        if (archive_ == address(0)) revert ZeroAddress();
        archive = IZoirynArchive(archive_);
    }

    // ---------------------------------------------------------------- admin

    /// @notice One-time: point the bond at the launched $ZOIRYN token.
    function setToken(address token_) external onlyOwner {
        if (address(token) != address(0)) revert TokenAlreadySet();
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
        emit TokenSet(token_);
    }

    /// @notice One-time: the court that may cut bonds. Never changeable afterwards.
    function setCourt(address court_) external onlyOwner {
        if (court != address(0)) revert CourtAlreadySet();
        if (court_ == address(0)) revert ZeroAddress();
        court = court_;
        emit CourtSet(court_);
    }

    // ---------------------------------------------------------------- holds

    /// @notice The court freezes a bond while a claim against the agent is open.
    function hold(uint256 id, uint256 claimed) external {
        if (msg.sender != court) revert NotCourt();
        openCases[id] += 1;
        openClaimed[id] += claimed;
        emit Held(id, openCases[id]);
    }

    function unhold(uint256 id, uint256 claimed) external {
        if (msg.sender != court) revert NotCourt();
        if (openCases[id] > 0) openCases[id] -= 1;
        openClaimed[id] = openClaimed[id] > claimed ? openClaimed[id] - claimed : 0;
        emit Held(id, openCases[id]);
    }

    function _courtOpen() internal view {
        if (court.code.length > 0 && ICourtPause(court).paused()) revert CourtPaused();
    }

    // ---------------------------------------------------------------- bond life

    /// @notice Anyone may add to a living agent's bond (keeper or sponsor).
    function post(uint256 id, uint256 amount) external nonReentrant whenNotPaused {
        if (address(token) == address(0)) revert TokenNotSet();
        if (amount == 0) revert ZeroAmount();
        if (!archive.exists(id)) revert Unknown();
        if (archive.isDeceased(id)) revert Deceased();

        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        uint256 got = token.balanceOf(address(this)) - before;

        Bond storage b = bonds[id];
        b.held += SafeCast.toUint128(got);
        totalHeld += got;
        emit Posted(id, msg.sender, got, b.held);
    }

    function requestRelease(uint256 id, uint256 amount) external {
        if (archive.keeperOf(id) != msg.sender) revert NotKeeper();
        if (archive.isDeceased(id)) revert Deceased();
        Bond storage b = bonds[id];
        if (amount == 0) revert ZeroAmount();
        if (amount > b.held) revert TooMuch();
        b.releasing = SafeCast.toUint128(amount);
        b.releaseAt = uint64(block.timestamp) + RELEASE_DELAY;
        emit ReleaseRequested(id, amount, b.releaseAt);
    }

    function cancelRelease(uint256 id) external {
        if (archive.keeperOf(id) != msg.sender) revert NotKeeper();
        Bond storage b = bonds[id];
        b.releasing = 0;
        b.releaseAt = 0;
        emit ReleaseCancelled(id);
    }

    function withdraw(uint256 id) external nonReentrant {
        if (archive.keeperOf(id) != msg.sender) revert NotKeeper();
        if (archive.isDeceased(id)) revert Deceased();
        if (openCases[id] > 0) revert UnderClaim();
        _courtOpen();
        Bond storage b = bonds[id];
        if (b.releasing == 0 || block.timestamp < b.releaseAt) revert NotReady();
        uint256 amount = b.releasing > b.held ? b.held : b.releasing;
        b.held -= SafeCast.toUint128(amount);
        b.releasing = 0;
        b.releaseAt = 0;
        totalHeld -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Released(id, msg.sender, amount);
    }

    // ---------------------------------------------------------------- court

    /// @notice Cut a bond and pay the injured party. `caseRef` points at the ruling.
    function slash(uint256 id, uint256 amount, address to, bytes32 caseRef) external nonReentrant {
        if (msg.sender != court) revert NotCourt();
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        Bond storage b = bonds[id];
        if (amount > b.held) revert TooMuch();
        b.held -= SafeCast.toUint128(amount);
        if (b.releasing > b.held) b.releasing = b.held;
        totalHeld -= amount;
        token.safeTransfer(to, amount);
        emit Slashed(id, to, amount, caseRef);
    }

    // ---------------------------------------------------------------- will

    /// @notice Once the archive closes an agent's file, its heir takes the whole bond.
    function inherit(uint256 id) external nonReentrant {
        if (!archive.isDeceased(id)) revert Alive();
        if (openCases[id] > 0) revert UnderClaim();
        _courtOpen();
        address heir = archive.heirOf(id);
        if (msg.sender != heir) revert NotHeir();
        Bond storage b = bonds[id];
        uint256 amount = b.held;
        if (amount == 0) revert ZeroAmount();
        b.held = 0;
        b.releasing = 0;
        b.releaseAt = 0;
        totalHeld -= amount;
        token.safeTransfer(heir, amount);
        emit Inherited(id, heir, amount);
    }
}
