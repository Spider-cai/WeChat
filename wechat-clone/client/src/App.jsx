import { useState } from 'react';
import { AppProvider, useUser } from './context/AppContext';
import LoginScreen from './components/LoginScreen';
import ChatScreen from './components/ChatScreen';
import './App.css';

function AppContent() {
  const { user } = useUser();
  
  return user ? <ChatScreen /> : <LoginScreen />;
}

function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

export default App;
