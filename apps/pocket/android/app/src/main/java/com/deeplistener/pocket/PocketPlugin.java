package com.deeplistener.pocket;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.net.Uri;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name="Pocket")
public class PocketPlugin extends Plugin {
    private static final int MAX_BYTES = 32 * 1024 * 1024;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Store store;

    private static class Store extends SQLiteOpenHelper {
        Store(Context context) { super(context, "course-pocket.db", null, 1); }
        @Override public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE pieces (name TEXT, part INTEGER, bytes BLOB NOT NULL, PRIMARY KEY(name,part))");
        }
        @Override public void onUpgrade(SQLiteDatabase db,int from,int to) {
            throw new IllegalStateException("Unsupported study database upgrade");
        }
    }
    @Override public void load() { store = new Store(getContext()); }
    @Override protected void handleOnDestroy() {
        io.execute(store::close);
        io.shutdown();
        super.handleOnDestroy();
    }

    // Clip data can exceed Android's cursor window. Chunk UTF-8 bytes, not characters.
    @PluginMethod public void commit(PluginCall call) {
        io.execute(() -> {
            try {
                JSObject values = call.getObject("values");
                if (values == null) { call.reject("缺少保存内容"); return; }
                SQLiteDatabase db = store.getWritableDatabase();
                db.beginTransaction();
                try {
                    Iterator<String> keys = values.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        if (!key.matches("state|lesson:[a-z][0-9]{2}")) throw new IllegalArgumentException();
                        byte[] data = values.getString(key).getBytes(StandardCharsets.UTF_8);
                        if (data.length == 0 || data.length > MAX_BYTES) throw new IllegalArgumentException();
                        db.delete("pieces","name=?",new String[]{key});
                        int width=128*1024;
                        for(int i=0;i<data.length;i+=width){
                            ContentValues piece=new ContentValues();
                            piece.put("name",key);
                            piece.put("part",i/width);
                            piece.put("bytes",java.util.Arrays.copyOfRange(data,i,Math.min(data.length,i+width)));
                            db.insertOrThrow("pieces",null,piece);
                        }
                    }
                    db.setTransactionSuccessful();
                } finally { db.endTransaction(); }
                call.resolve();
            } catch(Exception e) { call.reject("本机保存失败，请检查剩余空间"); }
        });
    }
    @PluginMethod public void list(PluginCall call) {
        io.execute(() -> {
            try(Cursor rows=store.getReadableDatabase().rawQuery("SELECT name,bytes FROM pieces ORDER BY name,part",null)){
                JSObject values=new JSObject();
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                String current=null;
                while (rows.moveToNext()){
                    String key=rows.getString(0);
                    if(!key.equals(current)){
                        if(current!=null) values.put(current,bytes.toString("UTF-8"));
                        bytes.reset();
                        current=key;
                    }
                    bytes.write(rows.getBlob(1));
                }
                if(current!=null)values.put(current,bytes.toString("UTF-8"));
                call.resolve(new JSObject().put("values",values));
            }catch(Exception e){call.reject("本机课程读取失败");}
        });
    }
    @PluginMethod public void openFile(PluginCall call){
        Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        startActivityForResult(call,open,"onOpened");
    }
    @PluginMethod public void saveFile(PluginCall call){
        Intent create=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE,"DeepListener-attempts.json");
        startActivityForResult(call,create,"onSaved");
    }
    private Uri selected(PluginCall call,ActivityResult result){
        if(call==null)return null;
        Uri uri=result.getResultCode()==Activity.RESULT_OK && result.getData()!=null ? result.getData().getData():null;
        if(uri==null || !"content".equals(uri.getScheme())){call.reject("已取消文件选择");return null;}
        return uri;
    }
    @ActivityCallback private void onOpened(PluginCall call,ActivityResult result){
        Uri uri=selected(call,result);
        if(uri==null)return;
        io.execute(()->{
            try(InputStream input=getContext().getContentResolver().openInputStream(uri)){
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                byte[] buffer=new byte[16384];
                int n;
                while((n=input.read(buffer))!=-1){
                    if(data.size()+n>MAX_BYTES){call.reject("文件超过 32 MB");return;}
                    data.write(buffer,0,n);
                }
                call.resolve(new JSObject().put("text",data.toString("UTF-8")));
            }catch(Exception e){call.reject("无法读取文件");}
        });
    }
    @ActivityCallback private void onSaved(PluginCall call,ActivityResult result){
        Uri uri=selected(call,result);
        if(uri==null)return;
        io.execute(()->{
            try(OutputStream stream=getContext().getContentResolver().openOutputStream(uri,"wt")){
                stream.write(call.getString("text").getBytes(StandardCharsets.UTF_8));
            }catch(Exception e){call.reject("保存文件失败");return;}
            call.resolve();
        });
    }
}
