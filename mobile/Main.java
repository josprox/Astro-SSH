package com.josprox.astrossh;

import android.app.*;
import android.os.*;
import android.content.*;
import android.webkit.*;
import android.view.*;
import android.security.keystore.*;
import android.util.Base64;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

final class Main {
    static {System.loadLibrary("ferrocore");}
    private static native boolean boot(String old);
    private static volatile Main active;
    private static SharedPreferences vault;
    final Documents documents;
    private final Activity owner;
    Main(Activity owner){
        this.owner=owner;
        active=this;
        documents=new Documents(owner);
        vault=owner.getSharedPreferences("vault",Context.MODE_PRIVATE);
        SharedPreferences prev=owner.getSharedPreferences("local",Context.MODE_PRIVATE);
        try{
            JSONObject pins=new JSONObject();
            for(String k:prev.getAll().keySet())if(k.startsWith("["))pins.put(k,prev.getString(k,""));
            JSONObject old=new JSONObject().put("profiles",new JSONArray(prev.getString("profiles","[]"))).put("pins",pins);
            if(!boot(old.toString()))throw new IOException();
        }catch(Exception e){throw new IllegalStateException("Inventario no disponible",e);}
    }
    void destroy(){documents.cancel();if(active==this)active=null;}
    public static String service(String payload){
        try{
            JSONArray call=new JSONArray(payload),args=call.getJSONArray(1);
            String op=call.getString(0);
            Main owner=active;
            if(op.equals("probeWeb")){
                try { return probeWeb(args.getString(0),args.getInt(1)); }
                catch(IOException offline){ return null; }
            }
            if(op.equals("updateCatalog")){
                try { return updateCatalog(args.getString(0),args.getInt(1)); }
                catch(IOException offline){ return null; }
            }
            if(op.equals("openRelease")&&owner!=null){
                owner.owner.startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(args.getString(0))));
                return "";
            }
            if(op.equals("background")&&owner!=null){owner.owner.runOnUiThread(()->owner.owner.moveTaskToBack(true));return "";}
            if(op.equals("wrap")||op.equals("unwrap")||op.equals("remove"))return secret(op,args);
            if(owner!=null)return owner.documents.handle(op,args);
        }catch(Exception ex){
            Main owner=active;
            String msg=ex.getMessage()!=null&&!ex.getMessage().isEmpty()?ex.getMessage():ex.getClass().getSimpleName();
            if(owner!=null)owner.owner.runOnUiThread(()->android.widget.Toast.makeText(owner.owner,"No se pudo completar la operación ("+msg+").",android.widget.Toast.LENGTH_LONG).show());
        }
        return null;
    }
    private static String probeWeb(String protocol,int port)throws IOException{
        if(!("https".equals(protocol)||"http".equals(protocol))||port<1||port>65535)return null;
        java.net.URL url=new java.net.URL(protocol,"127.0.0.1",port,"/");
        java.net.HttpURLConnection conn=(java.net.HttpURLConnection)url.openConnection(java.net.Proxy.NO_PROXY);
        conn.setInstanceFollowRedirects(false);
        conn.setUseCaches(false);
        conn.setRequestMethod("HEAD");
        conn.setConnectTimeout(3000);
        conn.setReadTimeout(3000);
        try {
            int code=conn.getResponseCode();
            return code>=100&&code<=599 ? Integer.toString(code) : null;
        } finally { conn.disconnect(); }
    }
    private static String updateCatalog(String url,int limit)throws IOException{
        javax.net.ssl.HttpsURLConnection conn=(javax.net.ssl.HttpsURLConnection)new java.net.URL(url).openConnection();
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(6000);
        conn.setInstanceFollowRedirects(false);
        try {
            if(conn.getResponseCode()!=200)return null;
            try(InputStream in=conn.getInputStream(); ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];
                for(int n;(n=in.read(buf))!=-1;){
                    if(bytes.size()+n>limit)return null;
                    bytes.write(buf,0,n);
                }
                return bytes.toString("UTF-8");
            }
        } finally { conn.disconnect(); }
    }
    private static synchronized String secret(String op,JSONArray args)throws Exception{
        String id=args.getString(0);
        if(op.equals("remove")){
            if(!vault.contains(id))return "missing";
            if(!vault.edit().remove(id).commit())throw new IOException("No se pudo eliminar del llavero");
            return "";
        }
        String alias="ferrosh.identity.v1";
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(!ks.containsAlias(alias)&&op.equals("wrap")){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            gen.generateKey();
        }
        java.security.Key ksKey=ks.getKey(alias,null);
        if(ksKey==null)throw new IOException("Clave maestra de Android no disponible");
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        if(op.equals("wrap")){
            c.init(Cipher.ENCRYPT_MODE,ksKey);
            c.updateAAD(id.getBytes("UTF-8"));
            JSONArray bytes=args.getJSONArray(1);
            byte[] raw=new byte[bytes.length()];
            for(int i=0;i<raw.length;i++)raw[i]=(byte)bytes.getInt(i);
            String data=Base64.encodeToString(c.getIV(),2)+"."+Base64.encodeToString(c.doFinal(raw),2);
            Arrays.fill(raw,(byte)0);
            if(!vault.edit().putString(id,data).commit())throw new IOException("No se pudo guardar en el llavero");
            return "";
        }
        String stored=vault.getString(id,"");
        String[] parts=stored.split("\\.");
        if(parts.length!=2)throw new IOException("Entrada del llavero ausente o dañada");
        c.init(Cipher.DECRYPT_MODE,ksKey,new GCMParameterSpec(128,Base64.decode(parts[0],2)));
        c.updateAAD(id.getBytes("UTF-8"));
        byte[] key=c.doFinal(Base64.decode(parts[1],2));
        JSONArray out=new JSONArray();
        for(byte b:key)out.put(b&255);
        Arrays.fill(key,(byte)0);
        return out.toString();
    }
}
