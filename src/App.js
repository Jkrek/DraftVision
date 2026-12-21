import React from 'react';
import './nocturne.css';
import './App.css';
import Navbar from './components/Navbar';
import CommandPalette from './components/CommandPalette';
import Ambient from './components/Ambient';
import PageMeta from './components/PageMeta';
import Ticker from './components/Ticker';
import Footer from './components/Footer';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Home from './components/pages/home';
import Services from './components/pages/services';
import Products from './components/pages/Products';
import SignUp from './components/pages/SignUp';
import Auth0ProviderWithHistory from './auth/auth0-provider-with-history';

import PredictionComponent from './components/PredictionComponent';
import Leaderboard from './components/pages/Leaderboard';
import MockDraft from './components/pages/MockDraft';
import HSProspects from './components/pages/HSProspects';
import Insights from './components/pages/Insights';
import BigBoard from './components/pages/BigBoard';
import PlayerPage from './components/pages/PlayerPage';
import Compare from './components/pages/Compare';
import Backtest from './components/pages/Backtest';
import Edge from './components/pages/Edge';
import DraftRoom from './components/pages/DraftRoom';
import TeamNeeds from './components/pages/TeamNeeds';

function App() {
  return (
    <Router>
      <Auth0ProviderWithHistory>
        <PageMeta />
        <Navbar />
        <CommandPalette />
        <Ambient />
        <Ticker />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/services" element={<Services />} />
          <Route path="/products" element={<Products />} />
          <Route path="/sign-up" element={<SignUp />} />
          <Route path="/predict" element={<PredictionComponent />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/big-board" element={<BigBoard />} />
          <Route path="/draft-room" element={<DraftRoom />} />
          <Route path="/mock-draft" element={<MockDraft />} />
          <Route path="/hs-prospects" element={<HSProspects />} />
          <Route path="/player/:slug" element={<PlayerPage />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/backtest" element={<Backtest />} />
          <Route path="/team-needs" element={<TeamNeeds />} />
          <Route path="/team-needs/:team" element={<TeamNeeds />} />
          <Route path="/futures" element={<Edge />} />
          {/* legacy path — the page moved to /futures; API paths (/api/edge*) are unchanged */}
          <Route path="/edge" element={<Navigate to="/futures" replace />} />
          {/* private owner dashboard — intentionally not linked from the nav */}
          <Route path="/insights" element={<Insights />} />
        </Routes>
        <Footer />
      </Auth0ProviderWithHistory>
    </Router>
  );
}

export default App;
