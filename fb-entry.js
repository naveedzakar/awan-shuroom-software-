import {initializeApp} from 'firebase/app';
import {initializeFirestore,getFirestore,persistentLocalCache,persistentMultipleTabManager,writeBatch,collection,doc,setDoc,deleteDoc,onSnapshot} from 'firebase/firestore';
import {getAuth,signInAnonymously} from 'firebase/auth';
window.FB={initializeApp,initializeFirestore,getFirestore,persistentLocalCache,persistentMultipleTabManager,writeBatch,collection,doc,setDoc,deleteDoc,onSnapshot,getAuth,signInAnonymously};
