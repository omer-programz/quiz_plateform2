const labels = {
  correct: 'Correct', wrong: 'Wrong', unanswered: 'Unanswered',
  selected: 'Submitted', submitted: 'Awaiting grade', graded: 'Graded',
}

export default function AnswerReview({ answers }) {
  return (
    <ol className="answer-review">
      {answers.map((answer, index) => (
        <li key={answer.id} className="answer-review-item">
          <div className="answer-review-heading">
            <strong>{index + 1}. {answer.text}</strong>
            <span className={'badge ' + answer.status}>{labels[answer.status] || answer.status}</span>
          </div>
          {answer.type !== 'mcq' ? (
            <div className="written-review">
              <span className="eyebrow">{answer.type === 'short' ? 'SHORT ANSWER' : 'LONG ANSWER'} · {answer.marks} marks</span>
              <p>{answer.answerText || 'No response submitted.'}</p>
              {answer.marksAwarded !== null && answer.marksAwarded !== undefined && <strong>{answer.marksAwarded} / {answer.marks} marks awarded</strong>}
              {answer.feedback && <small>Teacher feedback: {answer.feedback}</small>}
            </div>
          ) : (
            <ul className="review-options">
              {answer.options.map((option, optionIndex) => {
                const selected = option.index === answer.selectedIndex
                const correct = option.index === answer.correctIndex
                return (
                  <li key={option.index} className={correct ? 'correct' : selected ? answer.status : ''}>
                    <span>{String.fromCharCode(65 + optionIndex)}. {option.text}</span>
                    {correct && <span className="badge correct">Correct option</span>}
                    {selected && <span className={'badge ' + answer.status}>Selected</span>}
                  </li>
                )
              })}
            </ul>
          )}
        </li>
      ))}
    </ol>
  )
}
