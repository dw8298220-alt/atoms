import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Projects from './pages/Projects';
import Discover from './pages/Discover';
import Workspace from './pages/Workspace';
import Published from './pages/Published';
import SettingsModal from './components/SettingsModal';
import Toaster from './components/Toaster';

export default function App() {
  return (
    <>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/discover" element={<Discover />} />
        </Route>
        <Route path="/chat/:id" element={<Workspace />} />
        <Route path="/share/:id" element={<Workspace readOnly />} />
        <Route path="/p/:id" element={<Published />} />
      </Routes>
      <SettingsModal />
      <Toaster />
    </>
  );
}
