#!/usr/bin/env node

import { runCli } from "./app.js";

await runCli(process.argv.slice(2));
