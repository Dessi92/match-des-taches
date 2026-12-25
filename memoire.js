/* Mémoire partagée du jeu : relit la base toutes les 4 secondes et envoie chaque changement. */
window.ouvrirMemoire=(url,cle,code,etat)=>{
  let ver=null,tout=null,envois=0,compte=0,lit=false,fini=false;const abonnes=[];
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  async function appel(nom,corps){
    const stop=new AbortController(),t=setTimeout(()=>stop.abort(),12000);
    try{
      const r=await fetch(url+'/rest/v1/rpc/'+nom,{method:'POST',cache:'no-store',signal:stop.signal,headers:{apikey:cle,'Content-Type':'application/json'},body:JSON.stringify({p_code:code,...corps})});
      if(!r.ok)throw Object.assign(new Error('http '+r.status),{definitif:r.status<500&&r.status!==429});
      const d=await r.json();
      if(d.erreur)throw Object.assign(new Error(d.erreur),{code:d.erreur,definitif:true});
      return d;
    }finally{clearTimeout(t)}
  }
  const photo=c=>({docs:Object.entries(tout[c]||{}).map(([id,d])=>({id,data:()=>d})),metadata:{fromCache:false}});
  async function lire(){
    if(lit||envois||fini)return;
    lit=true;const debut=compte;
    try{
      const d=await appel('match_lire',{p_ver:ver});
      etat('ok');
      /* Un changement est parti pendant la lecture : cette réponse est déjà dépassée */
      if(d.fiches&&debut===compte){
        ver=d.ver;tout={};
        for(const [c,id,data] of d.fiches)(tout[c]=tout[c]||{})[id]=data;
        abonnes.forEach(([c,f])=>f(photo(c)));
      }
    }catch(e){if(e.code==='code')fini=true;etat(e.code==='code'?'code':'reseau')}
    finally{lit=false}
  }
  async function ecrire(col,id,data){
    envois++;compte++;
    try{
      /* Sans réseau, on garde le changement et on le renvoie jusqu'à ce que ça passe */
      for(let n=0;;n++)try{await appel('match_ecrire',{p_col:col,p_id:id,p_data:data});etat('ok');return}
        catch(e){if(e.definitif)throw e;if(n)etat('reseau');await pause(Math.min(4000,1000*(n+1)))}
    }catch(e){ver=null;throw e}               /* raté : la prochaine lecture remettra l'état réel */
    finally{envois--;setTimeout(lire,50)}
  }
  setInterval(()=>{if(!document.hidden)lire()},4000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)lire()});
  addEventListener('online',lire);
  setTimeout(lire);
  return{
    collection:c=>({onSnapshot:f=>{abonnes.push([c,f]);if(tout)f(photo(c))}}),
    doc:p=>{const i=p.indexOf('/'),col=p.slice(0,i),id=p.slice(i+1);return{
      set:d=>ecrire(col,id,d),
      delete:()=>ecrire(col,id,null),
      acquire:async({holder})=>({acquired:(await appel('match_verrou',{p_id:id,p_tel:holder})).pris}),
      get:async()=>{const d=await appel('match_lire',{p_ver:null}),l=d.fiches.find(x=>x[0]===col&&x[1]===id);return{exists:!!l,data:()=>l&&l[2]}}
    }}
  };
};
