export default function QuizClassDetails({ quiz }) {
  const details = [quiz.department, quiz.classSection].filter(Boolean)
  if (!details.length) return null
  return <p className="quiz-class-details">{details.join(' · ')}</p>
}
