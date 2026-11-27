import BetterSqlite3 = require('better-sqlite3');

import {Score} from '../IGame';
import {Color} from '../../common/Color';
import {PlayerId, SpectatorId} from '../../common/Types';
import {LastGameModel, LastGamePlayerModel} from '../../common/models/LastGameModel';

/*
 * Scores, corporations and generations come from `game_results`, written once when a game ends.
 * Names, colors and ids come from the game's last save, which is kept even after the game is compressed.
 * That save's creation time stands in for the completion time, because `completed_game` rows do not
 * outlive compression.
 */
const SQL = `
  SELECT
    r.generations AS generations,
    r.scores AS scores,
    g.created_time AS completed_time,
    json_extract(g.game, '$.spectatorId') AS spectator_id,
    (SELECT json_group_array(json(player)) FROM (
      SELECT json_object(
        'id', json_extract(p.value, '$.id'),
        'name', json_extract(p.value, '$.name'),
        'color', json_extract(p.value, '$.color'),
        'megaCredits', json_extract(p.value, '$.megaCredits')) AS player
      FROM json_each(g.game, '$.players') p
      ORDER BY p.key)) AS players
  FROM game_results r
  JOIN games g ON g.game_id = r.game_id
  WHERE r.players > 1
    AND g.save_id = (SELECT MAX(save_id) FROM games WHERE game_id = r.game_id)
  ORDER BY g.created_time DESC, g.rowid DESC
  LIMIT ?`;

type Row = {
  generations: number;
  /** JSON of `Array<Score>`, in the same order as `players`. */
  scores: string;
  /** Seconds since the epoch. */
  completed_time: number;
  spectator_id: SpectatorId | null;
  /** JSON of `Array<SavedPlayer>`. */
  players: string;
}

type SavedPlayer = {
  id: PlayerId;
  name: string;
  color: Color;
  megaCredits: number;
}

type RankedPlayer = LastGamePlayerModel & {megaCredits: number};

function toModel(row: Row): LastGameModel {
  const scores: Array<Score> = JSON.parse(row.scores);
  const savedPlayers: Array<SavedPlayer> = JSON.parse(row.players);

  const ranked: Array<RankedPlayer> = savedPlayers.map((player, idx) => ({
    name: player.name,
    color: player.color,
    corporations: (scores[idx]?.corporation ?? '').split('|').filter((name) => name.length > 0),
    score: scores[idx]?.playerScore ?? 0,
    megaCredits: player.megaCredits,
  }));
  // The game breaks tied scores by M€.
  ranked.sort((a, b) => (b.score - a.score) || (b.megaCredits - a.megaCredits));

  return {
    viewId: row.spectator_id ?? savedPlayers[0].id,
    completedTimeMs: Number(row.completed_time) * 1000,
    generations: row.generations,
    players: ranked.map(({name, color, corporations, score}) => ({name, color, corporations, score})),
  };
}

/** Returns the most recently completed multiplayer games stored in `db`, newest first, at most `limit` of them. */
export function selectCompletedGames(db: BetterSqlite3.Database, limit: number): Array<LastGameModel> {
  const rows = db.prepare<[number], Row>(SQL).all(limit);
  return rows.map(toModel);
}
