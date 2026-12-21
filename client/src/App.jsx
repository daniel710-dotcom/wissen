import { Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './lib/store.jsx';
import Feed from './components/Feed.jsx';
import { TabBar, Toast } from './components/bits.jsx';
import Detail from './pages/Detail.jsx';
import Welcome, { Logo, PasswordGate } from './pages/Welcome.jsx';
import Categories, { CategoryFeed } from './pages/Categories.jsx';
import Saved from './pages/Saved.jsx';
import Mine from './pages/Mine.jsx';
import Editor from './pages/Editor.jsx';
import Profile from './pages/Profile.jsx';

export default function App() {
  return (
    <AppProvider>
      <Shell />
      <Toast />
    </AppProvider>
  );
}

function Shell() {
  const { me } = useApp();
  const location = useLocation();

  if (!me) return <div className="boot"><Logo /></div>;
  if (!me.authed) return <PasswordGate />;
  if (!me.user) return <Welcome />;

  // Detailansicht als Overlay über der vorherigen Seite (Feed bleibt an seiner Position)
  const bg = location.state?.bg;
  const pageLocation = bg || location;
  const onFeed = pageLocation.pathname === '/';
  const hideTabs = /^\/(erstellen|bearbeiten)/.test(location.pathname) || (!bg && location.pathname.startsWith('/beitrag'));

  return (
    <div className="app">
      {/* Der Hauptfeed bleibt immer gemountet, damit Scroll-Position und Verlauf erhalten bleiben */}
      <div className={`main-feed ${onFeed ? '' : 'off'}`}>
        <Feed visible={onFeed && !bg} header={<div className="feed-header"><Logo small /><span className="feed-header-sub">Für dich</span></div>} />
      </div>
      {!onFeed && (
        <Routes location={pageLocation}>
          <Route path="/kategorien" element={<Categories />} />
          <Route path="/kategorie/:slug" element={<CategoryFeed />} />
          <Route path="/gespeichert" element={<Saved />} />
          <Route path="/meine" element={<Mine />} />
          <Route path="/erstellen" element={<Editor />} />
          <Route path="/bearbeiten/:id" element={<Editor key={pageLocation.pathname} />} />
          <Route path="/profil" element={<Profile />} />
          <Route path="/beitrag/:id" element={<Detail />} />
          <Route path="*" element={<div className="page"><p className="state-title pad">Seite nicht gefunden</p></div>} />
        </Routes>
      )}
      {bg && (
        <Routes>
          <Route path="/beitrag/:id" element={<Detail overlay />} />
        </Routes>
      )}
      {!hideTabs && <TabBar />}
    </div>
  );
}
