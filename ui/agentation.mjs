import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {Agentation} from 'agentation';

const annotationRoot = document.createElement('div');
document.body.append(annotationRoot);
createRoot(annotationRoot).render(createElement(Agentation));
