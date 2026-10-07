package dev.tessiv.security
import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

class StorageAccess(private val context: Context) {
    private val selected=mutableMapOf<String, Pair<Long,Long>>()
    private var root: DocumentFile?=null
    private var truncated=false
    fun inspect(uri: Uri): JSONObject {
        root=DocumentFile.fromTreeUri(context,uri) ?: throw IllegalArgumentException("Unsupported folder")
        selected.clear(); truncated=false
        val files=JSONArray()
        val visited=mutableSetOf<String>()
        fun visit(folder: DocumentFile, depth: Int) {
            if(visited.size>=2500) { truncated=true; return }
            if(!visited.add(folder.uri.toString())) return
            if(depth>6) { truncated=true; return }
            for(file in folder.listFiles()) {
                if(selected.size>=500) { truncated=true; break }
                if(file.isDirectory) visit(file,depth+1)
                else if(file.isFile) {
                    val size=file.length(); val modified=file.lastModified()
                    selected[file.uri.toString()]=Pair(size,modified)
                    files.put(JSONObject().put("uri",file.uri.toString()).put("name",file.name ?: "Unnamed file").put("size",size).put("modified",modified).put("apk",file.name?.endsWith(".apk",true)==true))
                }
            }
        }
        visit(root!!,0)
        // Hash only bounded small files, after explicit folder access. Large-file duplicate analysis remains unavailable.
        val groups=mutableMapOf<String,MutableList<String>>()
        val sizes=(0 until files.length()).groupBy { files.getJSONObject(it).getLong("size") }
        var hashBudget=32L*1024*1024
        for((size,indexes) in sizes) if(size in 1..(4L*1024*1024) && indexes.size>1) {
            for(i in indexes) if(size<=hashBudget) {
                val f=files.getJSONObject(i)
                try {
                    val md=MessageDigest.getInstance("SHA-256")
                    context.contentResolver.openInputStream(Uri.parse(f.getString("uri")))?.use { stream ->
                        val bytes=ByteArray(16384); var countTotal=0L
                        while(true) { val n=stream.read(bytes); if(n<0) break; countTotal+=n; if(countTotal>size) throw IllegalStateException("Changed file"); md.update(bytes,0,n) }
                        if(countTotal==size) groups.getOrPut(md.digest().joinToString("") { "%02x".format(it.toInt() and 255) }) { mutableListOf() }.add(f.getString("uri"))
                    }
                } catch(_: Exception) { /* inaccessible files aren't duplicates */ }
                hashBudget-=size
            }
        }
        val duplicates=groups.values.filter { it.size>1 }.flatten().toSet()
        for(i in 0 until files.length()) files.getJSONObject(i).put("duplicate", files.getJSONObject(i).getString("uri") in duplicates)
        return JSONObject().put("files",files).put("truncated",truncated).put("duplicateScope","SHA-256 comparison: files up to 4 MB, maximum 32 MB total. No automatic selection.")
    }
    fun delete(selection: JSONArray): JSONObject {
        require(selection.length() in 1..500)
        val input=(0 until selection.length()).map { selection.getString(it) }
        require(input.toSet().size==input.size && input.all { selected.containsKey(it) })
        val seen=mutableSetOf<String>(); val results=JSONArray(); var recovered=0L
        for(i in 0 until selection.length()) {
            val uriText=selection.getString(i); require(seen.add(uriText))
            val expected=selected.remove(uriText) ?: throw IllegalArgumentException("File was not selected through the folder picker")
            var deleted=false; var message="File changed, disappeared, or provider denied deletion"
            try {
                val file=DocumentFile.fromSingleUri(context,Uri.parse(uriText))
                if(file!=null && file.isFile && file.length()==expected.first && file.lastModified()==expected.second) { deleted=file.delete(); if(deleted) recovered+=expected.first }
                if(deleted) message="Deleted"
            } catch(_: Exception) { message="Provider rejected deletion" }
            results.put(JSONObject().put("uri",uriText).put("deleted",deleted).put("message",message))
        }
        return JSONObject().put("results",results).put("recovered",recovered)
    }
}

// Bounded public DocumentsContract access. No all-files permission or external library needed.
private class DocumentFile(private val context: Context, val uri: Uri, private val title: String?, private val mime: String, private val bytes: Long, private val modified: Long) {
    val name: String? get()=title
    val isDirectory: Boolean get()=mime==DocumentsContract.Document.MIME_TYPE_DIR
    val isFile: Boolean get()=!isDirectory
    fun length()=bytes
    fun lastModified()=modified
    fun delete()=DocumentsContract.deleteDocument(context.contentResolver,uri)
    fun listFiles(): List<DocumentFile> {
        val result=mutableListOf<DocumentFile>()
        val children=DocumentsContract.buildChildDocumentsUriUsingTree(uri,DocumentsContract.getDocumentId(uri))
        context.contentResolver.query(children,columns,null,null,null)?.use { cursor ->
            while(result.size<501 && cursor.moveToNext()) {
                val child=DocumentsContract.buildDocumentUriUsingTree(uri,cursor.getString(0))
                result.add(DocumentFile(context,child,cursor.getString(1),cursor.getString(2).orEmpty(),cursor.getLong(3).coerceAtLeast(0),cursor.getLong(4)))
            }
        }
        return result
    }
    companion object {
        private val columns=arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_SIZE,DocumentsContract.Document.COLUMN_LAST_MODIFIED)
        fun fromTreeUri(context: Context, uri: Uri): DocumentFile?=fromSingleUri(context,DocumentsContract.buildDocumentUriUsingTree(uri,DocumentsContract.getTreeDocumentId(uri)))
        fun fromSingleUri(context: Context, uri: Uri): DocumentFile?=context.contentResolver.query(uri,columns,null,null,null)?.use { c ->
            if(c.moveToFirst()) DocumentFile(context,uri,c.getString(1),c.getString(2).orEmpty(),c.getLong(3).coerceAtLeast(0),c.getLong(4)) else null
        }
    }
}
