import { Desktop } from './components/Desktop';
import { OsProvider } from './os/OsContext';

export default function App() {
  return (
    <OsProvider>
      <Desktop />
    </OsProvider>
  );
}
