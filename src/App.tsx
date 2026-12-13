import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, requestPersistence } from './db'
import { Notice } from './components/Notice'
import { CoverScreen } from './screens/CoverScreen'
import { HomeScreen } from './screens/HomeScreen'
import { BinderScreen } from './screens/BinderScreen'

type View = 'home' | 'cover' | 'pages'

export default function App() {
  const [view, setView] = useState<View>('home')

  // useLiveQuery devuelve undefined mientras carga; null = no existe todavía.
  const binder = useLiveQuery(async () => (await db.binder.get('main')) ?? null, [])
  const noticeAccepted = useLiveQuery(
    async () => (await db.meta.get('noticeAccepted'))?.value === true,
    [],
  )

  useEffect(() => {
    void requestPersistence()
  }, [])

  if (binder === undefined || noticeAccepted === undefined) return null

  if (binder === null) {
    return (
      <>
        <CoverScreen />
        {!noticeAccepted && <Notice />}
      </>
    )
  }

  if (view === 'cover') {
    return <CoverScreen binder={binder} onBack={() => setView('home')} />
  }

  if (view === 'pages') {
    return <BinderScreen binder={binder} onClose={() => setView('home')} />
  }

  return (
    <HomeScreen
      binder={binder}
      onOpen={() => setView('pages')}
      onEditCover={() => setView('cover')}
    />
  )
}
