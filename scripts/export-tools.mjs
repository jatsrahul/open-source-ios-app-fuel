// Writes oss/tools.json: Fuel's AI tools as plain JSON (toolsForExport output, an array of
// {name, description, params}) for the shared training-data generator.
//   npm run tools
import { writeFileSync } from 'node:fs'
import { TOOLS } from '../src/lib/tools-def.js'
import { toolsForExport } from '../src/lib/oss-ai-core.js'

const tools = toolsForExport(TOOLS)
writeFileSync(new URL('../oss/tools.json', import.meta.url), JSON.stringify(tools, null, 2) + '\n')
console.log(`oss/tools.json: ${tools.length} tools`)
