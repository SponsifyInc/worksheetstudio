// Regenerates the sample worksheets into ./sample-pdfs (copy any you want into pdfs/)  (npm run samples)
import { writeFileSync, mkdirSync } from 'fs'
mkdirSync('sample-pdfs', { recursive: true })
import { sheets, makeSample } from '../src/samples.js'
for (const t of [...Object.keys(sheets), 'Functions Table']) writeFileSync(`sample-pdfs/${t}.pdf`, await makeSample(t))
console.log('samples written')
