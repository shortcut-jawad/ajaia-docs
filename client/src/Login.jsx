import { useState } from 'react';

export default function Login({ users, onSignIn }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (email) => {
    setBusy(true);
    setError('');
    try {
      await onSignIn(email);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="card login-card">
        <h1>Ajaia Docs</h1>
        <p className="muted">
          Demo sign-in. Pick a seeded account; there are no passwords. Use two accounts (or two browsers) to try
          sharing.
        </p>
        <div className="login-users">
          {users.map((u) => (
            <button key={u.id} className="login-user" disabled={busy} onClick={() => signIn(u.email)}>
              <span className="avatar">{u.name[0]}</span>
              <span>
                <strong>{u.name}</strong>
                <br />
                <span className="muted small">{u.email}</span>
              </span>
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
