// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IArchiveForVault {
    function parties(uint256 id) external view returns (address keeper, address agent, bool deceased);
    function heirOf(uint256 id) external view returns (address);
}

/// @title ZoirynVault
/// @notice Plate IV, "at work". The keeper's money sits here, not in the agent's wallet.
///         The agent may only call what the mandate allows, only in the hours it allows,
///         and only spend up to a daily allowance. Anything else reverts before it happens.
///         The keeper can take the money back at any moment.
/// @dev    One clone per agent, created by ZoirynWorks. The agent and keeper are read live
///         from the archive, so a keeper transfer or a closed file takes effect at once.
///         The agent can never grant allowances (approve, permit, operator rights): those
///         would let money leave later, outside the meter. Only the keeper sets spenders.
///         HYPE is metered from the start; a metered asset with no allowance cannot leave.
contract ZoirynVault is Initializable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Limit {
        uint128 perDay;     // max outflow per UTC day
        uint128 spentToday;
        uint64 day;         // UTC day of spentToday
    }

    uint256 public constant MAX_TRACKED = 6;
    address internal constant NATIVE = address(0);

    IArchiveForVault public archive;
    uint256 public agentId;
    bool public paused;
    /// bit h set = hour h (UTC) is a working hour. 0 means every hour.
    uint24 public hoursMask;

    mapping(address target => mapping(bytes4 selector => bool)) public allowed;
    mapping(address asset => Limit) public limits;
    address[] public tracked; // assets whose outflow is metered (NATIVE included)

    event Executed(address indexed target, bytes4 indexed selector, uint256 value, bytes result);
    event Allowed(address indexed target, bytes4 indexed selector, bool ok);
    event LimitSet(address indexed asset, uint256 perDay);
    event HoursSet(uint24 mask);
    event Paused(bool paused);
    event Withdrawn(address indexed asset, address indexed to, uint256 amount);

    error NotKeeper();
    error NotAgent();
    error Closed();
    error IsPaused();
    error NotAllowed(address target, bytes4 selector);
    error OffHours(uint256 hour);
    error OverLimit(address asset, uint256 spent, uint256 perDay);
    error TooManyTracked();
    error CallFailed(bytes reason);
    error Forbidden(bytes4 selector);
    error NotKeeperOrHeir();
    error BadCalldata();
    error NotTracked();
    error NotAContract();

    constructor() {
        _disableInitializers();
    }

    function initialize(address archive_, uint256 agentId_) external initializer {
        archive = IArchiveForVault(archive_);
        agentId = agentId_;
        // HYPE is metered from day one with no allowance: the keeper opens it on purpose
        tracked.push(NATIVE);
    }

    /// @dev Selectors the agent may never call, whatever the keeper allowed: each one
    ///      hands someone else the power to move the vault's money later.
    function _forbidden(bytes4 sel) internal pure returns (bool) {
        return
            sel == 0x095ea7b3 || // approve(address,uint256)
            sel == 0x39509351 || // increaseAllowance(address,uint256)
            sel == 0xa22cb465 || // setApprovalForAll(address,bool)
            sel == 0xd505accf || // permit(address,address,uint256,uint256,uint8,bytes32,bytes32)
            sel == 0x87517c45 || // Permit2 approve(address,address,uint160,uint48)
            sel == 0x2b67b570 || // Permit2 permit(address,PermitSingle,bytes)
            sel == 0x2a2d80d1;   // Permit2 permit(address,PermitBatch,bytes)
    }

    receive() external payable {}

    // ---------------------------------------------------------------- views

    function parties() public view returns (address keeper, address agent, bool deceased) {
        return archive.parties(agentId);
    }

    function trackedAssets() external view returns (address[] memory) {
        return tracked;
    }

    function isWorkingHour(uint256 ts) public view returns (bool) {
        uint24 m = hoursMask;
        if (m == 0) return true;
        return (m >> ((ts / 3600) % 24)) & 1 == 1;
    }

    // ---------------------------------------------------------------- keeper

    modifier onlyKeeper() {
        (address keeper,,) = parties();
        if (msg.sender != keeper) revert NotKeeper();
        _;
    }

    /// @dev The keeper always; the heir once the archive has closed the file.
    modifier onlyKeeperOrHeir() {
        (address keeper,, bool deceased) = parties();
        if (msg.sender != keeper && !(deceased && msg.sender == archive.heirOf(agentId))) revert NotKeeperOrHeir();
        _;
    }

    function allow(address target, bytes4 selector, bool ok) external onlyKeeper {
        allowed[target][selector] = ok;
        emit Allowed(target, selector, ok);
    }

    /// @param asset token address, or address(0) for HYPE
    function setLimit(address asset, uint128 perDay) external onlyKeeper {
        if (asset != NATIVE && asset.code.length == 0) revert NotAContract();
        bool known;
        for (uint256 i; i < tracked.length; i++) if (tracked[i] == asset) known = true;
        if (!known) {
            if (tracked.length >= MAX_TRACKED) revert TooManyTracked();
            tracked.push(asset);
        }
        limits[asset].perDay = perDay;
        emit LimitSet(asset, perDay);
    }

    /// @notice Stop metering an asset (for example one whose balanceOf now reverts).
    function untrack(address asset) external onlyKeeper {
        uint256 n = tracked.length;
        for (uint256 i; i < n; i++) {
            if (tracked[i] == asset) {
                tracked[i] = tracked[n - 1];
                tracked.pop();
                delete limits[asset];
                emit LimitSet(asset, 0);
                return;
            }
        }
        revert NotTracked();
    }

    /// @notice The keeper grants a spender an allowance from the vault. The agent cannot.
    function approveSpender(address token, address spender, uint256 amount) external onlyKeeper nonReentrant {
        IERC20(token).forceApprove(spender, amount);
    }

    function setHours(uint24 mask) external onlyKeeper {
        hoursMask = mask;
        emit HoursSet(mask);
    }

    function setPaused(bool p) external onlyKeeper {
        paused = p;
        emit Paused(p);
    }

    /// @notice The keeper's money is always the keeper's. No delay, no permission.
    ///         After the file is closed, the heir may take it too.
    function withdraw(address asset, uint256 amount, address to) external onlyKeeperOrHeir nonReentrant {
        if (asset == NATIVE) {
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert CallFailed("");
        } else {
            IERC20(asset).safeTransfer(to, amount);
        }
        emit Withdrawn(asset, to, amount);
    }

    /// @notice Escape hatch: the keeper (or, after death, the heir) can call anything from
    ///         the vault, to unwind positions or rescue NFTs if the agent key is lost.
    function keeperCall(address target, uint256 value, bytes calldata data) external onlyKeeperOrHeir nonReentrant returns (bytes memory result) {
        bool ok;
        (ok, result) = target.call{value: value}(data);
        if (!ok) revert CallFailed(result);
    }

    // ---------------------------------------------------------------- agent

    function execute(address target, uint256 value, bytes calldata data) external nonReentrant returns (bytes memory result) {
        (, address agent, bool deceased) = parties();
        if (msg.sender != agent) revert NotAgent();
        if (deceased) revert Closed();
        if (paused) revert IsPaused();
        if (data.length != 0 && data.length < 4) revert BadCalldata();
        bytes4 sel = data.length >= 4 ? bytes4(data[:4]) : bytes4(0);
        if (_forbidden(sel)) revert Forbidden(sel);
        if (target == address(this)) revert NotAllowed(target, sel);
        if (!allowed[target][sel]) revert NotAllowed(target, sel);
        if (!isWorkingHour(block.timestamp)) revert OffHours((block.timestamp / 3600) % 24);

        uint256 n = tracked.length;
        uint256[] memory before = new uint256[](n);
        for (uint256 i; i < n; i++) before[i] = _balance(tracked[i]);

        bool ok;
        (ok, result) = target.call{value: value}(data);
        if (!ok) revert CallFailed(result);

        uint64 today = uint64(block.timestamp / 1 days);
        for (uint256 i; i < n; i++) {
            uint256 nowBal = _balance(tracked[i]);
            if (nowBal >= before[i]) continue;
            Limit storage l = limits[tracked[i]];
            if (l.day != today) {
                l.day = today;
                l.spentToday = 0;
            }
            uint256 spent = uint256(l.spentToday) + (before[i] - nowBal);
            if (spent > l.perDay) revert OverLimit(tracked[i], spent, l.perDay);
            l.spentToday = uint128(spent);
        }
        emit Executed(target, sel, value, result);
    }

    /// @dev A token whose balanceOf reverts reads as zero, so it cannot brick the vault.
    function _balance(address asset) internal view returns (uint256) {
        if (asset == NATIVE) return address(this).balance;
        (bool ok, bytes memory ret) = asset.staticcall(abi.encodeWithSelector(IERC20.balanceOf.selector, address(this)));
        return ok && ret.length >= 32 ? abi.decode(ret, (uint256)) : 0;
    }
}
