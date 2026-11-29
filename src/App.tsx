import React, { useEffect } from 'react';
import { LeftSidebar } from './components/panels/LeftSidebar';
import { WorkspaceModals } from './components/panels/Modals';
import { RightSidebar } from './components/panels/RightSidebar';
import { TopHeader } from './components/panels/TopHeader';
import { IsometricStage } from './components/stage/IsometricStage';
import { useWorkspaceSelector, workspaceActions } from './store/workspaceStore';

export const App: React.FC = () => {
  const theme = useWorkspaceSelector((s) => s.theme);

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        workspaceActions.closeAllOverlays();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <TopHeader />
      <div className="flex-1 p-2.5 sm:p-3.5 overflow-hidden flex">
        <div
          className="w-full h-full rounded-[24px] flex overflow-hidden border relative shadow-inner"
          style={{ background: 'var(--bg-shell)', borderColor: 'var(--border-col)' }}
        >
          <LeftSidebar />
          <IsometricStage />
          <RightSidebar />
        </div>
      </div>
      <WorkspaceModals />
    </>
  );
};

export default App;
