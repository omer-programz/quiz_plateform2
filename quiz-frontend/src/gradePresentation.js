// Presentation follows the grade already calculated by the server.
export function gradePresentation(grading) {
  switch (grading?.grade) {
    case 'A': return { label: 'Excellent', className: 'grade-excellent' }
    case 'B':
    case 'C': return { label: 'Good', className: 'grade-good' }
    case 'D': return { label: 'Average', className: 'grade-average' }
    case 'F': return { label: 'Fail', className: 'grade-fail' }
    default: return { label: 'Pending', className: 'grade-neutral' }
  }
}
