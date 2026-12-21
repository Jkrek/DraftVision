import React, { Suspense, lazy } from 'react';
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
import Auth0ProviderWithHistory from './auth/auth0-provider-with-history';
import NotFound from './components/pages/NotFound';

/* Every page but the home page loads on demand, so a first visit downloads
   the home page's code and not all sixteen pages'. */
const Services = lazy(() => import('./components/pages/services'));
const Products = lazy(() => import('./components/pages/Products'));
const SignUp = lazy(() => import('./components/pages/SignUp'));
const PredictionComponent = lazy(() => import('./components/PredictionComponent'));
const Leaderboard = lazy(() => import('./components/pages/Leaderboard'));
const MockDraft = lazy(() => import('./components/pages/MockDraft'));
const HSProspects = lazy(() => import('./components/pages/HSProspects'));
const Insights = lazy(() => import('./components/pages/Insights'));
const BigBoard = lazy(() => import('./components/pages/BigBoard'));
const PlayerPage = lazy(() => import('./components/pages/PlayerPage'));
const Compare = lazy(() => import('./components/pages/Compare'));
const Backtest = lazy(() => import('./components/pages/Backtest'));
const Edge = lazy(() => import('./components/pages/Edge'));
const DraftRoom = lazy(() => import('./components/pages/DraftRoom'));
const TeamNeeds = lazy(() => import('./components/pages/TeamNeeds'));

function PageFallback() {
  return <div className="page-loading" role="status" aria-live="polite"><span className="sr-only">Loading page</span></div>;
}


function App() {
  return (
    <Router>
      <Auth0ProviderWithHistory>
        <a className="skip-link" href="#main">Skip to content</a>
        <PageMeta />
        <Navbar />
        <CommandPalette />
        <Ambient />
        <Ticker />
        <main id="main" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>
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
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </main>
        <Footer />
      </Auth0ProviderWithHistory>
    </Router>
  );
}

export default App;
