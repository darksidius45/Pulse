import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './styles.css';
import Home from './pages/Home.tsx';
import Editor from './pages/Editor.tsx';
import Present from './pages/Present.tsx';
import Join from './pages/Join.tsx';
import SessionResults from './pages/SessionResults.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/edit/:pollId" element={<Editor />} />
        <Route path="/present/:sessionId" element={<Present />} />
        <Route path="/results/:sessionId" element={<SessionResults />} />
        <Route path="/join" element={<Join />} />
        <Route path="/j/:code" element={<Join />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
