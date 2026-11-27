import * as responses from '../server/responses';
import {Handler} from './Handler';
import {Context} from './IHandler';
import {Database} from '../database/Database';
import {Request} from '../Request';
import {Response} from '../Response';

/** How many games the list of last games holds. */
const LIMIT = 50;

/** Serves the most recently completed multiplayer games, newest first. */
export class ApiLastGames extends Handler {
  public static readonly INSTANCE = new ApiLastGames();
  private constructor() {
    super();
  }

  public override async get(_req: Request, res: Response, ctx: Context): Promise<void> {
    const games = await Database.getInstance().getCompletedGames?.(LIMIT) ?? [];
    responses.writeJson(res, ctx, games);
  }
}
