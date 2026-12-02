import React, { Fragment } from 'react';

// Renders the tutor's plain-text reply: paragraphs, line breaks and **bold**.
const Reply = ({ text }) => text.split(/\n{2,}/).map((para, i) => (
    <p key={i}>
        {para.split('\n').map((line, j) => (
            <Fragment key={j}>
                {j > 0 && <br />}
                {line.split(/(\*\*[^*]+\*\*)/g).map((part, k) => (
                    part.startsWith('**') && part.endsWith('**') ? <strong key={k}>{part.slice(2, -2)}</strong> : part
                ))}
            </Fragment>
        ))}
    </p>
));

export default Reply;
