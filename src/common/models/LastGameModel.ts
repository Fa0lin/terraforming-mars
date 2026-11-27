import {Color} from '../Color';
import {ParticipantId} from '../Types';

/** A finished multiplayer game, as listed among the last games played on this server. */
export type LastGameModel = {
  /** Opens this game's results page. The spectator's id when the game has one, otherwise a player's. */
  viewId: ParticipantId;
  completedTimeMs: number;
  generations: number;
  /** Ordered by final rank, winner first. */
  players: ReadonlyArray<LastGamePlayerModel>;
}

/** A player's result in a finished game. */
export type LastGamePlayerModel = {
  name: string;
  color: Color;
  /** Usually one. More when the player merged corporations. */
  corporations: ReadonlyArray<string>;
  score: number;
}
