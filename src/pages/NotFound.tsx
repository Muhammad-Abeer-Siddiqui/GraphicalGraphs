/**
 * 404 fallback route (`*`). Shown when no real route matches — e.g. a typo'd
 * path. Offers a clean way back to the home page via client-side routing.
 */

import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="cosmic-bg flex h-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 text-[15px] font-semibold tracking-tight text-slate-100">
        CodeMind<span className="text-plasma-blue">3D</span>
      </div>
      <h1 className="text-4xl font-bold text-slate-50">404</h1>
      <p className="mt-2 max-w-sm text-[14px] text-slate-400">
        That page doesn’t exist. Head back to the editor to visualize your code.
      </p>
      <Link
        to="/"
        className="mt-6 rounded-lg bg-plasma-violet/20 px-4 py-2 text-[13px] font-medium text-plasma-violet hover:bg-plasma-violet/30"
      >
        Return Home
      </Link>
    </div>
  );
}
