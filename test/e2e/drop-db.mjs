import process from "node:process";
// Drops the e2e database (and the temp dir) so setup starts from scratch.
import { MongoClient } from "mongodb";
import fs from "node:fs";

const url = process.env.MONGO_URL;
if (!url) throw new Error("MONGO_URL not set");
const client = new MongoClient(url);
await client.connect();
await client.db().dropDatabase();
await client.close();
fs.rmSync("/tmp/flowbat-b-e2e", { recursive: true, force: true });
fs.mkdirSync("/tmp/flowbat-b-e2e-dl", { recursive: true });
fs.mkdirSync("/tmp/flowbat-b-e2e", { recursive: true }); // SiLK temp files; the server does not create it
