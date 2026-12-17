// ConfigService (API.md §2.2, §2.5).

import type { ConfigDoc, ConfigUpdate } from "@flowbat/core";
import { planConfigUpdate } from "@flowbat/core";
import type { SetupStatus } from "@flowbat/core/api";
import type { UpdateFilter } from "mongodb";

import type { Collections } from "../db.js";
import { ensureConfig, findConfig } from "../db.js";
import { conflict, validation } from "../errors.js";
import type { LiveHub } from "../live.js";
import type { SetService } from "./sets.js";

export class ConfigService {
  constructor(
    private readonly c: Collections,
    private readonly live: LiveHub,
    private readonly sets: { ipsets: SetService; tuples: SetService },
  ) {}

  async get(): Promise<ConfigDoc> {
    return (await findConfig(this.c)) ?? ensureConfig(this.c);
  }

  async status(): Promise<SetupStatus> {
    const config = await findConfig(this.c);
    const hasUsers = (await this.c.users.countDocuments({}, { limit: 1 })) > 0;
    return { isSetupComplete: config?.isSetupComplete === true, hasUsers };
  }

  async update(body: ConfigUpdate): Promise<ConfigDoc> {
    const current = await this.get();
    if (body.isSetupComplete !== undefined && current.isSetupComplete) {
      throw validation(["isSetupComplete"], "Setup is already complete");
    }
    // SSH mode needs host/port/user: also check the merged document, not only the body.
    const merged = { ...current, ...body };
    if (merged.isSSH) {
      for (const key of ["host", "port", "user"] as const) {
        if (!merged[key]) throw validation([key], `${key} is required in SSH mode`);
      }
    }
    const modifier = planConfigUpdate({ $set: { ...body } }, new Date());
    const doc = await this.c.configs.findOneAndUpdate({ _id: current._id }, modifier as UpdateFilter<ConfigDoc>, {
      returnDocument: "after",
    });
    if (!doc) throw new Error("config disappeared");
    this.live.configChanged(doc);
    // server/configs.hooks.coffee (CONFIG_AFTER_UPDATE): every ipset and tuple must be rebuilt.
    await this.sets.ipsets.markAllStale();
    await this.sets.tuples.markAllStale();
    return doc;
  }

  async completeSetup(): Promise<SetupStatus> {
    const current = await this.get();
    if (current.isSetupComplete) throw conflict("Setup is already complete");
    const doc = await this.c.configs.findOneAndUpdate(
      { _id: current._id },
      { $set: { isSetupComplete: true, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (doc) this.live.configChanged(doc);
    return this.status();
  }
}
