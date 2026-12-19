import { Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import RoomPage from './pages/RoomPage';
import { Privacy, Terms } from './pages/Legal';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/salle/:code" element={<RoomPage />} />
      <Route path="/conditions" element={<Terms />} />
      <Route path="/confidentialite" element={<Privacy />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
