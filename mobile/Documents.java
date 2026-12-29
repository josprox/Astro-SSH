package com.josprox.astrossh;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.concurrent.*;
import java.util.*;
import org.json.JSONArray;

final class Documents {
    private final Activity owner;
    private final ContentResolver resolver;
    private final File root;
    private final Map<String,Uri> destinations=new ConcurrentHashMap<>();
    private volatile CompletableFuture<Uri> pending;
    private volatile int code=40;

    Documents(Activity a){
        owner=a;
        resolver=a.getContentResolver();
        root=new File(a.getCacheDir(),"staging");
        remove(root);
        root.mkdirs();
    }
    private static void remove(File f){
        File[] children=f.listFiles();
        if(children!=null)for(File child:children)remove(child);
        f.delete();
    }
    void result(int request,int status,Intent data){
        CompletableFuture<Uri> future=pending;
        if(request==code&&future!=null)future.complete(status==Activity.RESULT_OK&&data!=null?data.getData():null);
    }
    void cancel(){CompletableFuture<Uri> f=pending;if(f!=null)f.complete(null);}
    private synchronized Uri choose(String kind,String name)throws Exception{
        boolean save=kind.equals("save"),tree=kind.equals("tree")||kind.equals("destination");
        Intent it=new Intent(tree?Intent.ACTION_OPEN_DOCUMENT_TREE:save?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT);
        if(!tree)it.addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        if(save)it.putExtra(Intent.EXTRA_TITLE,name);
        CompletableFuture<Uri> result=new CompletableFuture<>();
        pending=result;
        int id=++code;
        owner.runOnUiThread(()->{
            try{owner.startActivityForResult(it,id);}
            catch(Exception e){result.completeExceptionally(e);}
        });
        try{return result.get(5,TimeUnit.MINUTES);}
        finally{pending=null;}
    }
    private static File child(File base,String name)throws IOException{
        if(name==null||name.isEmpty()||name.contains("/")||name.equals(".")||name.equals("..")||name.contains("\\"))throw new IOException();
        File out=new File(base,name);
        if(!out.getCanonicalFile().getParentFile().equals(base.getCanonicalFile())||out.exists())throw new IOException();
        return out;
    }
    private static void stream(InputStream in,OutputStream out,long max)throws Exception{
        try(InputStream src=in;OutputStream dst=out){
            byte[] b=new byte[65536];int len;
            while((len=src.read(b))!=-1){
                if((max-=len)<0)throw new IOException();
                dst.write(b,0,len);
            }
        }
    }
    private static String sanitizeName(String raw,String fallback){
        if(raw==null)return fallback;
        String clean=raw.replace('/','_').replace('\\','_').trim();
        if(clean.isEmpty()||clean.equals(".")||clean.equals(".."))return fallback;
        return clean;
    }
    private String name(Uri uri,String fallback){
        try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c!=null&&c.moveToFirst())return sanitizeName(c.getString(0),fallback);
        }catch(Exception ignored){}
        return fallback;
    }
    private void readTree(Uri uri,File dir,int depth)throws Exception{
        if(depth>64||!dir.mkdir())throw new IOException();
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(uri,DocumentsContract.getDocumentId(uri));
        try(Cursor c=resolver.query(children,new String[]{Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE},null,null,null)){
            if(c==null)throw new IOException();
            while(c.moveToNext()){
                Uri src=DocumentsContract.buildDocumentUriUsingTree(uri,c.getString(0));
                File dest=child(dir,c.getString(1));
                if(Document.MIME_TYPE_DIR.equals(c.getString(2)))readTree(src,dest,depth+1);
                else stream(resolver.openInputStream(src),new FileOutputStream(dest),Long.MAX_VALUE);
            }
        }
    }
    private void writeTree(File dir,Uri parent)throws Exception{
        for(File f:Objects.requireNonNull(dir.listFiles())){
            Uri dst=DocumentsContract.createDocument(resolver,parent,f.isDirectory()?Document.MIME_TYPE_DIR:"application/octet-stream",f.getName());
            if(dst==null)throw new IOException();
            if(f.isDirectory())writeTree(f,dst);
            else stream(new FileInputStream(f),resolver.openOutputStream(dst,"wt"),Long.MAX_VALUE);
        }
    }
    String handle(String op,JSONArray args)throws Exception{
        if(op.equals("choose")){
            String kind=args.getString(0),hint=args.getString(1);
            Uri uri=choose(kind,hint);
            if(uri==null)return "";
            if(!"content".equals(uri.getScheme()))throw new IOException();
            File stage=new File(root,UUID.randomUUID().toString());
            if(!stage.mkdirs())throw new IOException();
            try{
                File file;
                if(kind.equals("tree")||kind.equals("destination")){
                    uri=DocumentsContract.buildDocumentUriUsingTree(uri,DocumentsContract.getTreeDocumentId(uri));
                    file=child(stage,kind.equals("tree")?name(uri,"folder"):"download");
                    if(kind.equals("tree"))readTree(uri,file,0);
                    else if(!file.mkdir())throw new IOException();
                }else{
                    file=child(stage,name(uri,hint.equals("key")?"key.pem":"archivo"));
                    if(kind.equals("open"))stream(resolver.openInputStream(uri),new FileOutputStream(file),hint.equals("key")?65536:Long.MAX_VALUE);
                }
                destinations.put(file.getPath(),uri);
                return file.getPath();
            }catch(Exception e){remove(stage);throw e;}
        }
        String path=args.getString(0);
        File file=new File(path);
        Uri uri=destinations.get(path);
        if(uri==null)throw new IOException();
        if(op.equals("release")){
            destinations.remove(path);
            remove(file.getParentFile());
        }else if(op.equals("commit")){
            if(file.isDirectory())writeTree(file,uri);
            else stream(new FileInputStream(file),resolver.openOutputStream(uri,"wt"),Long.MAX_VALUE);
        }
        return "";
    }
}
