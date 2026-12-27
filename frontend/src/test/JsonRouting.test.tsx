import {it,expect,vi,afterEach} from 'vitest'
import {render,screen,fireEvent,waitFor,act,cleanup} from '@testing-library/react'
import {ThemeProvider} from '@/hooks/useTheme'
import {RouterProvider,createMemoryRouter} from 'react-router'
import {EditorView} from '@codemirror/view'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import JsonRouting from '@/pages/JsonRouting'
const {post}=vi.hoisted(()=>({post:vi.fn()}))
vi.mock('@/utils',async(importOriginal)=>({...await importOriginal<typeof import('@/utils')>(),HttpUtil:{post}}))
afterEach(()=>{cleanup();post.mockReset();localStorage.clear()})
it.each(['light','dark','ultra'])('shared JSON editor in %s mode',async(mode)=>{
localStorage.setItem('theme-mode',mode==='light'?'light':'dark')
localStorage.setItem('isUltraDarkThemeEnabled',String(mode==='ultra'))
const obj={revision:'1',template:'{"routing":{"rules":[]},"dns":{}}',backup:'no'}
post.mockImplementation(async(url)=>url.endsWith('profile')?{success:true,obj,msg:'OK'}:{success:true,obj:{}})
const router=createMemoryRouter([{path:'/',element:<JsonRouting/>}])
const {container}=render(<QueryClientProvider client={new QueryClient()}><ThemeProvider><RouterProvider router={router}/></ThemeProvider></QueryClientProvider>)
await waitFor(()=>expect(container.querySelector('.cm-editor')).toBeTruthy())
expect(container.querySelector('.xray-page')?.classList.contains('is-dark')).toBe(mode!=='light')
expect(container.querySelector('.xray-page')?.classList.contains('is-ultra')).toBe(mode==='ultra')
const view=()=>EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!
fireEvent.click(screen.getByText('DNS'))
expect(view().state.doc.toString()).toBe('{}')
await act(async()=>view().dispatch({changes:{from:0,to:2,insert:'{"servers":["1.1.1.1"]}'}}))
fireEvent.click(screen.getByText('Весь JSON'))
expect(JSON.parse(view().state.doc.toString())).toEqual({routing:{rules:[]},dns:{servers:['1.1.1.1']}})
fireEvent.click(screen.getByText('Проверить и сохранить'))
await waitFor(()=>expect(post.mock.calls.some(c=>c[1]?.action==='save')).toBe(true))
})
