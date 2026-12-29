const FIELD_GROUPS = [
  {
    name: 'Network',
    fields: [
      ['server-port', 'Server port (TCP for NetherNet)', 'number'],
      ['server-portv6', 'IPv6 port (UDP)', 'number'],
      ['server-ip', 'Bind address', 'text'],
      ['transport', 'Network transport', 'transport'],
      ['enable-lan-visibility', 'LAN discovery', 'bool'],
      ['server-udp-ports', 'NetherNet UDP ports', 'text'],
    ],
  },
  {
    name: 'Server',
    fields: [
      ['server-name', 'Server name / MOTD', 'text'],
      ['max-players', 'Max players', 'number'],
      ['allow-list', 'Allow list (whitelist)', 'bool'],
      ['online-mode', 'Xbox Live authentication', 'bool'],
      ['default-player-permission-level', 'Default permission', 'permission'],
      ['texturepack-required', 'Require resource pack', 'bool'],
    ],
  },
  {
    name: 'Gameplay',
    fields: [
      ['gamemode', 'Default game mode', 'gamemode'],
      ['difficulty', 'Difficulty', 'difficulty'],
      ['force-gamemode', 'Force game mode', 'bool'],
      ['allow-cheats', 'Allow cheats', 'bool'],
      ['level-name', 'Active world', 'text'],
      ['level-seed', 'World seed', 'text'],
      ['view-distance', 'View distance', 'number'],
      ['tick-distance', 'Tick distance', 'number'],
      ['player-idle-timeout', 'Player idle timeout (minutes)', 'number'],
      ['max-threads', 'Max threads', 'number'],
    ],
  },
];
const GROUPED_KEYS = new Set(
  FIELD_GROUPS.flatMap((group) => group.fields.map(([key]) => key)),
);

module.exports = { FIELD_GROUPS, GROUPED_KEYS };
