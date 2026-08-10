import React from 'react';
import ReactDOM from 'react-dom/client';
import './engine/storageBackend.js'; // installs window.storage if absent (standalone build)
import './styles.css';
import { App } from './components/App.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
