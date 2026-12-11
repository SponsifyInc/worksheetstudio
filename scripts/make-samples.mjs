// Generates sample worksheets into ./pdfs  (node scripts/make-samples.mjs)
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { writeFileSync } from 'fs'
const sheets = {
  'Algebra Practice': ['Solve for x: 3x + 7 = 22', 'Factor completely: x^2 - 5x + 6', 'Solve the system: 2x + y = 7 and x - y = 2', 'Simplify: (4x^3 y^2) / (2x y^5)', 'Find all real solutions of x^2 + 4x - 12 = 0', 'Solve the inequality: -2(x - 3) > 4x + 18', 'Write the equation of the line through (1, 2) and (4, 11).', 'Expand: (2x - 3)^2'],
  'Geometry & Trig': ['A right triangle has legs 6 and 8. Find the hypotenuse.', 'Find the area of a circle with radius 5 cm.', 'Evaluate sin(30 deg) + cos(60 deg).', 'Two angles are supplementary; one is 3 times the other. Find both.', 'Graph y = 2x - 1 and find its x- and y-intercepts.', 'Find the distance between (-2, 3) and (4, -5).'],
  'Calculus Warm-up': ['Differentiate f(x) = 3x^4 - 2x^2 + 7x - 1', 'Evaluate the limit as x -> 2 of (x^2 - 4)/(x - 2)', 'Integrate: the integral of (6x^2 + 2x) dx', 'Find the critical points of g(x) = x^3 - 3x', 'Find the slope of the tangent to y = sqrt(x) at x = 4.', 'Compute the area under y = x^2 from x = 0 to x = 3.'],
}
for (const [title, qs] of Object.entries(sheets)) {
  const doc = await PDFDocument.create()
  const f = await doc.embedFont(StandardFonts.Helvetica), b = await doc.embedFont(StandardFonts.HelveticaBold)
  let page, y
  const newPage = () => { page = doc.addPage([612, 792]); y = 740 }
  newPage()
  page.drawText(title, { x: 56, y, size: 20, font: b }); y -= 22
  page.drawText('Name: ____________________     Show all work.', { x: 56, y, size: 10, font: f }); y -= 40
  qs.forEach((q, i) => {
    if (y < 150) newPage()
    page.drawText(`${i + 1}.`, { x: 56, y, size: 12, font: b })
    page.drawText(q, { x: 80, y, size: 12, font: f })
    y -= 150
  })
  writeFileSync(`pdfs/${title}.pdf`, await doc.save())
}
console.log('samples written')
