import React from 'react';
import EduBot from '../public/EduBot';
import '../../styles/ai-launcher.css';

// The landing page's robot head (EduBot): the face of the AI tutor everywhere. .ail-eye blinks it.
const EduMark = ({ size = 40 }) => (
    <span className="ail-mark" style={{ width: size, height: size }}><EduBot size={size} eyeClass="ail-eye" /></span>
);

export default EduMark;
