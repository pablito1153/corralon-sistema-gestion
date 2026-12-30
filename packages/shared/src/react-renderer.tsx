'use client';
import {createElement,Fragment,useState,type ReactNode} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {isMoneyInput} from './money-format';
import {attributesToProps,domToReact,Element,type DOMNode,type HTMLReactParserOptions} from 'html-react-parser';
import parse from 'html-react-parser';
type NativeHandler=(this:HTMLElement,event:Event)=>unknown;
type Action={id:string;attribute:string;handler:NativeHandler;refs:number};
const safeEvents=new Set(['click','change','input','keydown','keyup','submit','mousedown','contextmenu']);
const blockedTags=new Set(['script','iframe','object','embed','base','meta','link']);
function unsafeUrl(value:string):boolean{
 const compact=value.replace(/[\u0000-\u0020\u007f]/g,'');
 return /^(?:javascript|vbscript):/i.test(compact)||(/^data:/i.test(compact)&&!/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(compact));
}
/** Preserve the trusted demo templates while React owns every rendered screen.
 * Native event semantics are intentional: change, input, keydown, submit and this
 * must behave exactly as the original rather than being reinterpreted by React.
 */
export function createMarkupRenderer(){
 const actions=new Map<string,Action>();let sweepPending=false;
 const scheduleSweep=()=>{if(sweepPending)return;sweepPending=true;queueMicrotask(()=>{sweepPending=false;for(const [id,a]of actions)if(a.refs===0)actions.delete(id);});};
 const roots=new Map<HTMLElement,Root>(); let revision=0;
 const slots=new Map<HTMLElement,(content:ReactNode)=>void>();
 // Dynamic children stay in the same React tree. Creating another root inside
 // a React-owned button, form or table leaves competing owners of its children.
 function TemplateElement({tag,attributes,handlers,children}:{tag:string;attributes:Record<string,any>;handlers:Action[];children?:ReactNode}){
  const [view,setView]=useState({content:children,key:0});
  const ref=(element:HTMLElement|null)=>{
   if(!element)return;
   slots.set(element,content=>setView(previous=>({content,key:previous.key+1})));
   for(const action of handlers){actions.set(action.id,action);action.refs++;(element as any)[action.attribute]=function(event:Event){return action.handler.call(element,event);};}
   return ()=>{slots.delete(element);for(const action of handlers){action.refs--;if(action.refs===0)actions.delete(action.id);}};
  };
  return createElement(tag,{...attributes,ref},view.content===undefined?undefined:createElement(Fragment,{key:view.key},view.content));
 }
 const options:HTMLReactParserOptions={replace(node){
  if(!(node instanceof Element))return;
  if(blockedTags.has(node.name))return createElement(Fragment);
  const attributes={...node.attribs};const handlers:Action[]=[];
  for(const [key,value]of Object.entries(attributes)){
   if(key.startsWith('data-peuser-event-')){const a=actions.get(value);if(a&&a.attribute==='on'+key.slice('data-peuser-event-'.length))handlers.push(a);delete attributes[key];}
   else if(/^on/i.test(key)||key==='srcdoc'||(['href','src','action','formaction','xlink:href'].includes(key)&&unsafeUrl(value)))delete attributes[key];
  }
  const props=attributesToProps(attributes) as Record<string,any>;
  for(const key of Object.keys(props))if(/^on/i.test(key))delete props[key];
  if(node.name==='input'){
   // Number inputs cannot contain grouping dots. Keep React's own type in sync
   // with the currency mask so a later input event cannot clear 1.000.000.
   if(isMoneyInput(node.attribs)){
    props.type='text';
    props.inputMode=node.attribs['data-money']==='dec'||(Number(node.attribs.step)>0&&Number(node.attribs.step)<1)?'decimal':'numeric';
   }
   if('value' in props){props.defaultValue=props.value;delete props.value;}
   if('checked' in props){props.defaultChecked=props.checked;delete props.checked;}
  }
  if(node.name==='select'){
   const selected:string[]=[];
   const text=(nodes:DOMNode[]):string=>nodes.map(child=>'data' in child?child.data:child instanceof Element?text(child.children as DOMNode[]):'').join('');
   const collect=(nodes:DOMNode[])=>nodes.forEach(child=>{if(child instanceof Element){if(child.name==='option'&&'selected' in child.attribs)selected.push(child.attribs.value??text(child.children as DOMNode[]));collect(child.children as DOMNode[]);}});
   collect(node.children as DOMNode[]);
   if(selected.length)props.defaultValue=props.multiple?selected:selected[0];
  }
  if(node.name==='option'){
   delete props.selected;
   if(!('value'in props))props.value=node.children.map(child=>'data'in child?child.data:'').join('');
  }
  if(node.name==='textarea'){
   props.defaultValue=node.children.map(child=>'data'in child?child.data:'').join('');
   return createElement(TemplateElement,{tag:node.name,attributes:props,handlers});
  }
  return createElement(TemplateElement,{tag:node.name,attributes:props,handlers,children:node.children.length?domToReact(node.children as DOMNode[],options):undefined});
 }};
 return {
  action(event:string,handler:NativeHandler):string{
   if(!safeEvents.has(event))throw new Error('Evento no permitido.');
   const id=globalThis.crypto.randomUUID();actions.set(id,{id,attribute:'on'+event,handler,refs:0});scheduleSweep();
   return 'data-peuser-event-'+event+'="'+id+'"';
  },
  render(element:HTMLElement|null,html:unknown){
   if(!element)throw new Error('No se encontró el contenedor de la pantalla.');
   const content:ReactNode=parse(String(html??''),options);
   const update=slots.get(element);
   if(update){flushSync(()=>update(content));return;}
   // A parent render removes nested render targets. Unmount them first.
   for(const [target,root]of roots)if(target!==element&&element.contains(target)){flushSync(()=>root.unmount());roots.delete(target);}
   let root=roots.get(element);if(!root){root=createRoot(element);roots.set(element,root);}
   const activeRoot=root;
   flushSync(()=>activeRoot.render(createElement(Fragment,{key:++revision},content)));
  },
  dispose(){for(const root of roots.values())root.unmount();roots.clear();slots.clear();actions.clear();}
 };
}
