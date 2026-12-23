import test from "node:test";
import assert from "node:assert/strict";
import {Script} from "node:vm";
import widget from "../src/widget.generated.mjs";
test("embedded widget JavaScript parses",()=>{
  const script=widget.match(/<script>([\s\S]*)<\/script>/)?.[1];
  assert.ok(script);
  assert.doesNotThrow(()=>new Script(script));
  assert.equal(script.includes("<!-- SCRIPT -->"),false);
});
