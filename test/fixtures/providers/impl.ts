import { NodeInjectable, nodeInject } from "@illuma/core";
import { DB } from "./tokens";

@NodeInjectable()
export class UserService {
  private readonly _db = nodeInject(DB);

  public cfg(): string {
    return this._db.cfg;
  }
}
