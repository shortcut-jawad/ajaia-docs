import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Login from './Login.jsx';
import DocList from './DocList.jsx';
// The editor (TipTap/ProseMirror) is most of the bundle; the document list doesn't need it.
const DocEditor = lazy(() => import('./DocEditor.jsx'));
import { navigate } from './nav.js';

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const match = hash.match(/^#\/d\/([\w-]+)/);
  return match ? { page: 'doc', id: match[1] } : { page: 'list' };
}

export default function App() {
  const route = useHashRoute();
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [users, setUsers] = useState([]);

  useEffect(() => {
    api.me().then((me) => setUser(me ?? null), () => setUser(null));
    api.users().then(setUsers, () => setUsers([]));
  }, []);

  const switchUser = useCallback(async (email) => {
    setUser(await api.signIn(email));
  }, []);

  const signOut = async () => {
    await api.signOut();
    setUser(null);
    navigate('/');
  };

  if (user === undefined) return <div className="center muted">Loading…</div>;
  if (!user) return <Login users={users} onSignIn={switchUser} />;

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="logo" aria-hidden>
            ▤
          </span>
          Ajaia Docs
        </a>
        <div className="topbar-right">
          <label className="switch-user">
            <span className="muted small">Signed in as</span>
            <select value={user.email} onChange={(e) => switchUser(e.target.value)} aria-label="Switch demo user">
              {users.map((u) => (
                <option key={u.id} value={u.email}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          </label>
          <button className="btn ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main>
        {route.page === 'doc' ? (
          <Suspense fallback={<p className="page muted">Loading editor…</p>}>
            <DocEditor key={`${route.id}:${user.id}`} id={route.id} user={user} users={users} />
          </Suspense>
        ) : (
          <DocList key={user.id} user={user} />
        )}
      </main>
    </div>
  );
}
