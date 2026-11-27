import {expect} from 'chai';
import {testGame} from './TestGame';
import {IGame} from '@/server/IGame';

const DAY_MS = 86_400_000;
const CREATED_MS = 1_700_000_000_000;

describe('Game.expectedPurgeTimeMs', () => {
  const ENV_VARS = ['MAX_GAME_DAYS', 'POSTGRES_HOST'] as const;
  let savedEnv: Map<string, string | undefined>;
  let game: IGame;

  beforeEach(() => {
    savedEnv = new Map(ENV_VARS.map((name) => [name, process.env[name]]));
    for (const name of ENV_VARS) {
      delete process.env[name];
    }
    [game] = testGame(2);
    game.createdTime = new Date(CREATED_MS);
  });

  afterEach(() => {
    for (const [name, value] of savedEnv) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it('is 0 when no limit is set and the database is not PostgreSQL, because nothing purges the game', () => {
    expect(game.expectedPurgeTimeMs()).eq(0);
  });

  it('follows MAX_GAME_DAYS when it is set', () => {
    process.env.MAX_GAME_DAYS = '5';

    expect(game.expectedPurgeTimeMs()).eq(CREATED_MS + 5 * DAY_MS);
  });

  it('is 10 days after creation on PostgreSQL when no limit is set', () => {
    process.env.POSTGRES_HOST = 'localhost';

    expect(game.expectedPurgeTimeMs()).eq(CREATED_MS + 10 * DAY_MS);
  });

  it('follows MAX_GAME_DAYS on PostgreSQL too', () => {
    process.env.POSTGRES_HOST = 'localhost';
    process.env.MAX_GAME_DAYS = '3';

    expect(game.expectedPurgeTimeMs()).eq(CREATED_MS + 3 * DAY_MS);
  });

  it('is 0 for a game without a creation time', () => {
    process.env.MAX_GAME_DAYS = '5';
    game.createdTime = new Date(0);

    expect(game.expectedPurgeTimeMs()).eq(0);
  });
});
