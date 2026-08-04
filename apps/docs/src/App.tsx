import { Route, Routes } from 'react-router';
import { Layout } from './components/layout';
import { HomePage } from './routes/home-page';
import { LessonPage } from './routes/lesson-page';

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/lesson/:lessonId" element={<LessonPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </Layout>
  );
}
