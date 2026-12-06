// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title ZoirynArchive
/// @notice The register of living agents on ZOIRYN. Every agent is filed here as a
///         specimen: who keeps it, which wallet it acts from, when it was born, when it
///         was last seen alive, and who inherits it when it goes quiet for good.
/// @dev    The archive holds no funds. The agent wallet must confirm a filing before
///         the archive will vouch for it, so nobody can file someone else's agent as
///         their own. Bond, Vault, Arena, Court and Ledger read the archive.
contract ZoirynArchive {
    struct Specimen {
        address keeper;     // the human (or contract) that owns the agent
        address agent;      // the wallet the agent signs from
        address heir;       // who inherits when the agent is declared deceased
        uint64 bornAt;
        uint64 lastSeen;
        uint32 willDays;    // days of silence before anyone may declare it deceased
        bool deceased;
        bool confirmed;     // the agent wallet signed that this filing is its own
        string uri;         // off-chain specimen sheet (name, model, mandate)
    }

    uint32 public constant MIN_WILL_DAYS = 7;
    uint32 public constant MAX_WILL_DAYS = 365;

    uint256 public count;
    mapping(uint256 id => Specimen) private _specimens;
    /// confirmed filings only: one agent wallet, one specimen
    mapping(address agent => uint256 id) public idOfAgent;

    event Born(uint256 indexed id, address indexed keeper, address indexed agent, address heir, uint32 willDays, string uri);
    event Confirmed(uint256 indexed id, address indexed agent);
    event AgentChanged(uint256 indexed id, address indexed from, address indexed to);
    event Seen(uint256 indexed id, uint64 at);
    event HeirChanged(uint256 indexed id, address heir, uint32 willDays);
    event SheetChanged(uint256 indexed id, string uri);
    event KeeperChanged(uint256 indexed id, address indexed from, address indexed to);
    event Deceased(uint256 indexed id, address indexed heir, uint64 lastSeen);

    error NotKeeper();
    error NotAgent();
    error NotKeeperOrAgent();
    error AgentTaken();
    error AlreadyConfirmed();
    error ZeroAddress();
    error BadWill();
    error IsDeceased();
    error StillAlive();
    error Unknown();

    modifier onlyKeeper(uint256 id) {
        if (_specimens[id].keeper != msg.sender) revert NotKeeper();
        if (_specimens[id].deceased) revert IsDeceased();
        _;
    }

    /// @notice File a new agent. The caller becomes its keeper. The agent wallet then
    ///         calls `confirm` (the runner kit does it) to make the filing count.
    function birth(address agent, address heir, uint32 willDays, string calldata uri) external returns (uint256 id) {
        if (agent == address(0) || heir == address(0)) revert ZeroAddress();
        if (idOfAgent[agent] != 0) revert AgentTaken();
        if (willDays < MIN_WILL_DAYS || willDays > MAX_WILL_DAYS) revert BadWill();

        id = ++count;
        uint64 now_ = uint64(block.timestamp);
        Specimen storage s = _specimens[id];
        s.keeper = msg.sender;
        s.agent = agent;
        s.heir = heir;
        s.bornAt = now_;
        s.lastSeen = now_;
        s.willDays = willDays;
        s.uri = uri;
        emit Born(id, msg.sender, agent, heir, willDays, uri);
        // a keeper filing its own wallet as the agent needs no second signature
        if (agent == msg.sender) _confirm(id, s);
    }

    /// @notice The agent wallet accepts this filing as its own.
    function confirm(uint256 id) external {
        Specimen storage s = _specimens[id];
        if (s.keeper == address(0)) revert Unknown();
        if (s.deceased) revert IsDeceased();
        if (msg.sender != s.agent) revert NotAgent();
        if (s.confirmed) revert AlreadyConfirmed();
        if (idOfAgent[s.agent] != 0) revert AgentTaken();
        _confirm(id, s);
    }

    function _confirm(uint256 id, Specimen storage s) internal {
        s.confirmed = true;
        idOfAgent[s.agent] = id;
        s.lastSeen = uint64(block.timestamp);
        emit Confirmed(id, s.agent);
    }

    /// @notice Rotate a lost or compromised agent key. The new wallet must confirm again.
    function setAgent(uint256 id, address agent) external onlyKeeper(id) {
        if (agent == address(0)) revert ZeroAddress();
        if (idOfAgent[agent] != 0) revert AgentTaken();
        Specimen storage s = _specimens[id];
        if (s.confirmed) delete idOfAgent[s.agent];
        emit AgentChanged(id, s.agent, agent);
        s.agent = agent;
        s.confirmed = false;
        if (agent == msg.sender) _confirm(id, s);
    }

    /// @notice Proof of life. The agent wallet or its keeper may sign it.
    function heartbeat(uint256 id) external {
        Specimen storage s = _specimens[id];
        if (s.keeper == address(0)) revert Unknown();
        if (s.deceased) revert IsDeceased();
        if (msg.sender != s.agent && msg.sender != s.keeper) revert NotKeeperOrAgent();
        s.lastSeen = uint64(block.timestamp);
        emit Seen(id, s.lastSeen);
    }

    function setHeir(uint256 id, address heir, uint32 willDays) external onlyKeeper(id) {
        if (heir == address(0)) revert ZeroAddress();
        if (willDays < MIN_WILL_DAYS || willDays > MAX_WILL_DAYS) revert BadWill();
        Specimen storage s = _specimens[id];
        s.heir = heir;
        s.willDays = willDays;
        s.lastSeen = uint64(block.timestamp);
        emit HeirChanged(id, heir, willDays);
    }

    function setSheet(uint256 id, string calldata uri) external onlyKeeper(id) {
        _specimens[id].uri = uri;
        emit SheetChanged(id, uri);
    }

    function transferKeeper(uint256 id, address to) external onlyKeeper(id) {
        if (to == address(0)) revert ZeroAddress();
        emit KeeperChanged(id, msg.sender, to);
        _specimens[id].keeper = to;
    }

    /// @notice Anyone may close the file once the agent has been silent past its will.
    function declareDeceased(uint256 id) external {
        Specimen storage s = _specimens[id];
        if (s.keeper == address(0)) revert Unknown();
        if (s.deceased) revert IsDeceased();
        if (block.timestamp <= uint256(s.lastSeen) + uint256(s.willDays) * 1 days) revert StillAlive();
        s.deceased = true;
        emit Deceased(id, s.heir, s.lastSeen);
    }

    function specimen(uint256 id) external view returns (Specimen memory) {
        return _specimens[id];
    }

    /// @notice Keeper, agent wallet and whether the file is closed, in one read.
    function parties(uint256 id) external view returns (address keeper, address agent, bool deceased) {
        Specimen storage s = _specimens[id];
        return (s.keeper, s.agent, s.deceased);
    }

    function keeperOf(uint256 id) external view returns (address) {
        return _specimens[id].keeper;
    }

    function exists(uint256 id) external view returns (bool) {
        return _specimens[id].keeper != address(0);
    }

    function isDeceased(uint256 id) external view returns (bool) {
        return _specimens[id].deceased;
    }

    function isConfirmed(uint256 id) external view returns (bool) {
        return _specimens[id].confirmed;
    }

    function heirOf(uint256 id) external view returns (address) {
        return _specimens[id].heir;
    }
}
