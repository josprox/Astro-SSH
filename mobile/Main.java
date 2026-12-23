package app.ferrosh.mobile;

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
            if(op.equals("background")&&owner!=null){owner.owner.runOnUiThread(()->owner.owner.moveTaskToBack(true));return "";}
            if(op.equals("wrap")||op.equals("unwrap")||op.equals("remove"))return secret(op,args);
            if(owner!=null)return owner.documents.handle(op,args);
        }catch(Exception ex){
            Main owner=active;
            if(owner!=null)owner.owner.runOnUiThread(()->android.widget.Toast.makeText(owner.owner,"No se pudo completar la operación. Revisa el archivo, el espacio y los permisos.",android.widget.Toast.LENGTH_LONG).show());
        }
        return null;
    }
    private static synchronized String secret(String op,JSONArray args)throws Exception{
        String id=args.getString(0);
        if(op.equals("remove")){
            if(!vault.contains(id))return "missing";
            if(!vault.edit().remove(id).commit())throw new IOException();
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
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        if(op.equals("wrap")){
            c.init(Cipher.ENCRYPT_MODE,ks.getKey(alias,null));
            c.updateAAD(id.getBytes("UTF-8"));
            JSONArray bytes=args.getJSONArray(1);
            byte[] raw=new byte[bytes.length()];
            for(int i=0;i<raw.length;i++)raw[i]=(byte)bytes.getInt(i);
            String data=Base64.encodeToString(c.getIV(),2)+"."+Base64.encodeToString(c.doFinal(raw),2);
            Arrays.fill(raw,(byte)0);
            if(!vault.edit().putString(id,data).commit())throw new IOException();
            return "";
        }
        String[] parts=vault.getString(id,"").split("\\.");
        c.init(Cipher.DECRYPT_MODE,ks.getKey(alias,null),new GCMParameterSpec(128,Base64.decode(parts[0],2)));
        c.updateAAD(id.getBytes("UTF-8"));
        byte[] key=c.doFinal(Base64.decode(parts[1],2));
        JSONArray out=new JSONArray();
        for(byte b:key)out.put(b&255);
        Arrays.fill(key,(byte)0);
        return out.toString();
    }
}
