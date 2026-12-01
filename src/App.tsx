import React, { useEffect } from 'react';
import { MobileShell } from './components/mobile/MobileShell';
import { LeftSidebar } from './components/panels/LeftSidebar';
import { WorkspaceModals } from './components/panels/Modals';
import { RightSidebar } from './components/panels/RightSidebar';
import { TopHeader } from './components/panels/TopHeader';
import { IsometricStage } from './components/stage/IsometricStage';
import { useViewportMode, type ViewportMode } from './hooks/useViewportMode';
import {
  useWorkspaceActions,
  useWorkspaceSelector,
  WorkspaceProvider,
  type WorkspaceStore,
} from './store/workspaceStore';

const DesktopShell: React.FC = () => (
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
    <WorkspaceModals viewportMode="desktop" />
  </>
);

const WorkspaceShell: React.FC<{ viewportModeOverride?: ViewportMode }> = ({
  viewportModeOverride,
}) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const actions = useWorkspaceActions();
  const detectedMode = useViewportMode();
  const viewportMode = viewportModeOverride ?? detectedMode;

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (freeze) {
      document.body.setAttribute('data-freeze', 'true');
    } else {
      document.body.removeAttribute('data-freeze');
    }
  }, [freeze]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        actions.closeAllOverlays();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions]);

  return viewportMode === 'mobile' ? <MobileShell /> : <DesktopShell />;
};

export const App: React.FC<{
  store?: WorkspaceStore;
  viewportMode?: ViewportMode;
}> = ({ store, viewportMode }) => (
  <WorkspaceProvider store={store}>
    <WorkspaceShell viewportModeOverride={viewportMode} />
  </WorkspaceProvider>
);
