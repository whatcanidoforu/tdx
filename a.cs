#region 程序集 UVCV_Core_ClassLibrary, Version=1.0.9855.27991, Culture=neutral, PublicKeyToken=null
// D:\rgk\rgk-code\RGKUVPrintingMgr\RGKUVPrintingMgr\RGKUVPrintingMgr\libs\UVCV_Core_ClassLibrary.dll
// Decompiled with ICSharpCode.Decompiler 9.1.0.7988
#endregion

using System;
using System.Runtime.CompilerServices;
using System.Runtime.ExceptionServices;
using System.Runtime.InteropServices;
using _003CCppImplementationDetails_003E;
using cv;
using Lib_NS;
using OpenCvSharp;
using std;
using uvcvInternal;

namespace UVCVCoreClassLibrary;

public class UVCVCoreProcessTool : IDisposable
{
    private UVCVCoreProcessTool()
    {
    }

    private void _007EUVCVCoreProcessTool()
    {
    }

    private void _0021UVCVCoreProcessTool()
    {
    }

    public static int CoreProcess_RequestStop()
    {
        return global::_003CModule_003E.Lib_NS_002ECoreLib_RequestStop();
    }

    public unsafe static int CoreProcess_GetProcessState(out int state, out int progressPercent)
    {
        System.Runtime.CompilerServices.Unsafe.SkipInit(out CoreLibProcessState coreLibProcessState);
        System.Runtime.CompilerServices.Unsafe.SkipInit(out int num);
        int result = global::_003CModule_003E.Lib_NS_002ECoreLib_GetProcessState(&coreLibProcessState, &num);
        state = (int)coreLibProcessState;
        progressPercent = num;
        return result;
    }

    public unsafe static int CoreProcess_USBKeyCheck(out string outLogInfo)
    {
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_USBKeyCheck Enter");
        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
        int result;
        try
        {
            result = global::_003CModule_003E.Lib_NS_002ECoreLib_USBKeyCheck(&obj);
            string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj);
            outLogInfo += text;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_USBKeyCheck Exit");
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return result;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }
    }

    public unsafe static int CoreProcess_StitchScans(string inOutStitchXMLFilePath, string inCfgFilePath, out OpenCvSharp.Mat outImgResult_Gray, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        //Discarded unreachable code: IL_01c8
        //IL_0019: Expected I, but got I8
        outImgResult_Gray = null;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_StitchScans Enter");
        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj);
        int result;
        int result2;
        int result3;
        int result4;
        try
        {
            StitchSession* ptr = null;
            OpenCvSharp.Mat mat = null;
            try
            {
                ptr = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECreateStitchSession(&obj);
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr2 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj2, inCfgFilePath);
                int num;
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr3 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj3, inOutStitchXMLFilePath);
                    try
                    {
                        num = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EPrepareStitchSession(ptr, ptr3, ptr2);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                if (num != 0)
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog_Simple(ref outLogInfo, global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj));
                    result = num;
                    goto IL_022f;
                }

                System.Runtime.CompilerServices.Unsafe.SkipInit(out int num2);
                System.Runtime.CompilerServices.Unsafe.SkipInit(out int num3);
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EStitchSessionSize(ptr, &num2, &num3);
                MatType matType = 0;
                MatType matType2 = matType;
                mat = new OpenCvSharp.Mat(num2, num3, matType);
                IntPtr data = mat.Data;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat2);
                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat2, num2, num3, 0, data.ToPointer(), (ulong)mat.Step());
                try
                {
                    int num4 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECompleteStitchSession(ptr, &mat2);
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog_Simple(ref outLogInfo, global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj));
                    if (num4 != 0)
                    {
                        result2 = num4;
                        goto IL_011c;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat2);
                    throw;
                }

                try
                {
                    if (!global::_003CModule_003E.cv_002EMat_002Eempty(&mat2) && (*(int*)(&mat2) & 0xFFF) == 0)
                    {
                        IntPtr data2 = mat.Data;
                        if (System.Runtime.CompilerServices.Unsafe.As<cv.Mat, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat2, 16)) == (nint)data2.ToPointer())
                        {
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_StitchScans Exit");
                            outImgResult_Gray = mat;
                            mat = null;
                            result3 = 0;
                            goto IL_017d;
                        }
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat2);
                    throw;
                }

                try
                {
                    result4 = -10003;
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat2);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat2);
                goto IL_01fb;
            IL_017d:
                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat2);
                goto IL_01e1;
            IL_011c:
                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat2);
            }
            finally
            {
                ((IDisposable)mat)?.Dispose();
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EReleaseStitchSession(ptr);
            }
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return result2;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

    IL_022f:
        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return result;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

    IL_01fb:
        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return result4;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

    IL_01e1:
        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return result3;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }
    }

    public unsafe static int CoreProcess_ExtractEdgeImage(OpenCvSharp.Mat inImg_Gray, string inCfgFilePath, out OpenCvSharp.Mat outImgResult, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        //Discarded unreachable code: IL_0217
        //IL_000b: Expected I8, but got I
        //IL_0139: Expected I, but got I8
        //IL_00f3: Expected I, but got I8
        //IL_00f3: Expected I, but got I8
        //IL_0103: Expected I, but got I8
        uint num = 0u;
        long num2 = (nint)stackalloc byte[global::_003CModule_003E.__CxxQueryExceptionSize()];
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ExtractEdgeImage Enter");
        outImgResult = null;
        if (inImg_Gray != null && !inImg_Gray.Empty())
        {
            MatType matType = 0;
            if (!(inImg_Gray.Type() != matType))
            {
                IntPtr data = inImg_Gray.Data;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat, inImg_Gray.Rows, inImg_Gray.Cols, 0, data.ToPointer(), (ulong)inImg_Gray.Step());
                System.Runtime.CompilerServices.Unsafe.SkipInit(out int num3);
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj, inCfgFilePath);
                    try
                    {
                        MatType type = 0;
                        OpenCvSharp.Mat mat2 = new OpenCvSharp.Mat(inImg_Gray.Rows, inImg_Gray.Cols, type);
                        IntPtr data2 = mat2.Data;
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat3);
                        global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat3, mat2.Rows, mat2.Cols, 0, data2.ToPointer(), (ulong)mat2.Step());
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj2, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                            try
                            {
                                try
                                {
                                    num3 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EExtractEdgeNativeBridge(&mat, &obj, &mat3, &obj2, needDebugImg);
                                }
                                catch when (((Func<bool>)delegate
                                {
                                    // Could not convert BlockContainer to single expression
                                    uint exceptionCode = (uint)Marshal.GetExceptionCode();
                                    return (byte)global::_003CModule_003E.__CxxExceptionFilter((void*)Marshal.GetExceptionPointers(), null, 0, null) != 0;
                                }).Invoke())
                                {
                                    uint num4 = 0u;
                                    global::_003CModule_003E.__CxxRegisterExceptionObject((void*)Marshal.GetExceptionPointers(), (void*)num2);
                                    try
                                    {
                                        try
                                        {
                                            OpenCvSharp.Mat mat4 = mat2;
                                            ((IDisposable)mat2)?.Dispose();
                                            global::_003CModule_003E._CxxThrowException(null, null);
                                            goto end_IL_0104;
                                        }
                                        catch when (((Func<bool>)delegate
                                        {
                                            // Could not convert BlockContainer to single expression
                                            num4 = (uint)global::_003CModule_003E.__CxxDetectRethrow((void*)Marshal.GetExceptionPointers());
                                            return (byte)num4 != 0;
                                        }).Invoke())
                                        {
                                        }

                                        if (num4 != 0)
                                        {
                                            throw;
                                        }

                                    end_IL_0104:;
                                    }
                                    finally
                                    {
                                        global::_003CModule_003E.__CxxUnregisterExceptionObject((void*)num2, (int)num4);
                                    }
                                }
                                finally
                                {
                                    GC.KeepAlive(inImg_Gray);
                                    GC.KeepAlive(mat2);
                                }

                                string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj2);
                                outLogInfo += text;
                                if (num3 == 0 && !global::_003CModule_003E.cv_002EMat_002Eempty(&mat3))
                                {
                                    outImgResult = mat2;
                                }
                                else
                                {
                                    ((IDisposable)mat2)?.Dispose();
                                }

                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ExtractEdgeImage Exit");
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat3);
                            throw;
                        }

                        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
                return num3;
            }
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "Expected nonempty CV_8UC1 input");
        return -10001;
    }

    public unsafe static int CoreProcess_MinimizeEdgeImage(OpenCvSharp.Mat inEdgeImg, int compuNoiseArea, out Rect outMinimizeImgRect, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_MinimizeEdgeImage Enter");
        Rect rect = new Rect(0, 0, 0, 0);
        outMinimizeImgRect = rect;
        if (inEdgeImg != null && !inEdgeImg.Empty())
        {
            MatType matType = 0;
            if (!(inEdgeImg.Type() != matType))
            {
                if (compuNoiseArea < 0)
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "compuNoiseArea must be nonnegative");
                    return -10001;
                }

                IntPtr data = inEdgeImg.Data;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat, inEdgeImg.Rows, inEdgeImg.Cols, 0, data.ToPointer(), (ulong)inEdgeImg.Step());
                int num;
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                    try
                    {
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out Rect__003Cint_003E rect__003Cint_003E);
                        *(int*)(&rect__003Cint_003E) = 0;
                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 4)) = 0;
                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 8)) = 0;
                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 12)) = 0;
                        try
                        {
                            num = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EMinimizeEdgeNativeBridge(&mat, compuNoiseArea, &rect__003Cint_003E, &obj, needDebugImg);
                        }
                        finally
                        {
                            GC.KeepAlive(inEdgeImg);
                        }

                        string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj);
                        outLogInfo += text;
                        if (num == 0)
                        {
                            Rect rect2 = new Rect(*(int*)(&rect__003Cint_003E), System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 4)), System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 8)), System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 12)));
                            outMinimizeImgRect = rect2;
                        }

                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_MinimizeEdgeImage Exit");
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
                return num;
            }
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "Expected nonempty CV_8UC1 edge image");
        return -10001;
    }

    public unsafe static int CoreProcess_MatchImage(OpenCvSharp.Mat inScanImg_Gray, OpenCvSharp.Mat inTemplateImg, OpenCvSharp.Mat inTemplateMaskImg, string inCfgFilePath, string outMatchResultXMLFilePath, string outPreviewImgPath, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        uint num = 0u;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_MatchImage Enter");
        if (inScanImg_Gray != null && inTemplateImg != null && inTemplateMaskImg != null && !inScanImg_Gray.Empty() && !inTemplateImg.Empty() && !inTemplateMaskImg.Empty())
        {
            IntPtr data = inScanImg_Gray.Data;
            MatType matType = inScanImg_Gray.Type();
            System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
            global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat, inScanImg_Gray.Rows, inScanImg_Gray.Cols, (int)matType, data.ToPointer(), (ulong)inScanImg_Gray.Step());
            int result;
            try
            {
                IntPtr data2 = inTemplateImg.Data;
                MatType matType2 = inTemplateImg.Type();
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat2);
                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat2, inTemplateImg.Rows, inTemplateImg.Cols, (int)matType2, data2.ToPointer(), (ulong)inTemplateImg.Step());
                try
                {
                    IntPtr data3 = inTemplateMaskImg.Data;
                    MatType matType3 = inTemplateMaskImg.Type();
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat3);
                    global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat3, inTemplateMaskImg.Rows, inTemplateMaskImg.Cols, (int)matType3, data3.ToPointer(), (ulong)inTemplateMaskImg.Step());
                    try
                    {
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj, inCfgFilePath);
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj2, outMatchResultXMLFilePath);
                            try
                            {
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj3, outPreviewImgPath);
                                try
                                {
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj4, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                                    try
                                    {
                                        try
                                        {
                                            result = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EMatchNativeBridge(&mat, &mat2, &mat3, &obj, &obj2, &obj3, &obj4, needDebugImg);
                                        }
                                        finally
                                        {
                                            GC.KeepAlive(inScanImg_Gray);
                                            GC.KeepAlive(inTemplateImg);
                                            GC.KeepAlive(inTemplateMaskImg);
                                        }

                                        string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj4);
                                        outLogInfo += text;
                                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_MatchImage Exit");
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                                        throw;
                                    }

                                    try
                                    {
                                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                                        throw;
                                    }
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                                    throw;
                                }

                                try
                                {
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                                    throw;
                                }
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                            throw;
                        }
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat3);
                        throw;
                    }

                    global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat3);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat2);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat2);
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                throw;
            }

            global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
            return result;
        }

        return -10001;
    }

    public unsafe static int CoreProcess_ParsePrnFile(string inPrnFilePath, string outPrnXMLFilePath, out OpenCvSharp.Mat outPreviewImg, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        uint num = 0u;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ParsePrnFile Enter");
        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj, inPrnFilePath);
        int num2;
        try
        {
            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj2, outPrnXMLFilePath);
            try
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat);
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj3, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                    try
                    {
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                        basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis = &obj4;
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj5);
                        basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis2 = &obj5;
                        global::_003CModule_003E.std_002E_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002E_007Bctor_007D((_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E*)(&obj4));
                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Construct_lv_contents(&obj4, &obj2);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), pThis);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002E_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002E_007Bctor_007D((_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E*)(&obj5));
                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Construct_lv_contents(&obj5, &obj);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), pThis2);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis);
                            throw;
                        }

                        num2 = global::_003CModule_003E.Lib_NS_002ECoreLib_ImgProcess_ParsePrnFile(&obj5, &obj4, &mat, &obj3, needDebugImg);
                        OpenCvSharp.Mat mat2 = ((num2 != 0 || global::_003CModule_003E.cv_002EMat_002Eempty(&mat)) ? null : global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EToManagedMatCopy(&mat));
                        outPreviewImg = mat2;
                        string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj3);
                        outLogInfo += text;
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ParsePrnFile Exit");
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                throw;
            }

            try
            {
                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                throw;
            }
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

        try
        {
            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            return num2;
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
            throw;
        }
    }

    public unsafe static int CoreProcess_ChangePrnFile(OpenCvSharp.Mat inScanImg, string inPrnXMLFilePath, string inMatchResultXMLFilePath, string inScanCropScaleJSONFilePath, int inDpiX, int inDpiY, string outPrnFilePath, string outPreviewImgPath, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        uint num = 0u;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ChangePrnFile Enter");
        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
        global::_003CModule_003E.UVCVCoreClassLibrary_002EToNativeMat(&mat, inScanImg);
        int result;
        try
        {
            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj, inPrnXMLFilePath);
            try
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj2, inScanCropScaleJSONFilePath);
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj3, inMatchResultXMLFilePath);
                    try
                    {
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj4, outPrnFilePath);
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj5);
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj5, outPreviewImgPath);
                            try
                            {
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj6);
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj6, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                                try
                                {
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj7);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis = &obj7;
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj8);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis2 = &obj8;
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj9);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis3 = &obj9;
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj10);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis4 = &obj10;
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj11);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* pThis5 = &obj11;
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat2);
                                    cv.Mat* ptr = &mat2;
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr2 = global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj7, &obj5);
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr3;
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr4;
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr5;
                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* ptr6;
                                    cv.Mat* ptr7;
                                    try
                                    {
                                        ptr3 = global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj8, &obj4);
                                        try
                                        {
                                            ptr4 = global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj9, &obj3);
                                            try
                                            {
                                                ptr5 = global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj10, &obj2);
                                                try
                                                {
                                                    ptr6 = global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj11, &obj);
                                                    try
                                                    {
                                                        ptr7 = global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat2, &mat);
                                                    }
                                                    catch
                                                    {
                                                        //try-fault
                                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis5);
                                                        throw;
                                                    }
                                                }
                                                catch
                                                {
                                                    //try-fault
                                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis4);
                                                    throw;
                                                }
                                            }
                                            catch
                                            {
                                                //try-fault
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis3);
                                                throw;
                                            }
                                        }
                                        catch
                                        {
                                            //try-fault
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis2);
                                            throw;
                                        }
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), pThis);
                                        throw;
                                    }

                                    result = global::_003CModule_003E.Lib_NS_002ECoreLib_ImgProcess_ChangePrnFile(ptr7, ptr6, ptr5, ptr4, inDpiX, inDpiY, ptr3, ptr2, &obj6, needDebugImg);
                                    string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj6);
                                    outLogInfo += text;
                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ChangePrnFile Exit");
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj6);
                                    throw;
                                }

                                try
                                {
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj6);
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj6);
                                    throw;
                                }
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj5);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                            throw;
                        }
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                throw;
            }

            try
            {
                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                throw;
            }
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
            throw;
        }

        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
        return result;
    }

    public unsafe static int CoreProcess_WriteTiffFile(PrintConfigStruct config, out PrintResultStruct outResult)
    {
        string text = null;
        uint num = 0u;
        PrintResultStruct printResultStruct = new PrintResultStruct();
        printResultStruct.inTemplateColorImgPathList = new string[0];
        printResultStruct.inTemplateColorImgPrintCountList = new int[0];
        outResult = printResultStruct;
        text = "";
        if (config == null)
        {
            _ = text + "PrintConfigStruct must not be null\n";
            return -12001;
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "CoreProcess_WriteTiffFile Config Enter");
        OpenCvSharp.Mat inScanImg_Gray = config.inScanImg_Gray;
        System.Runtime.CompilerServices.Unsafe.SkipInit(out vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E obj);
        System.Runtime.CompilerServices.Unsafe.SkipInit(out vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E obj2);
        if (inScanImg_Gray != null && !inScanImg_Gray.Empty())
        {
            MatType matType = 0;
            if (!(inScanImg_Gray.Type() != matType))
            {
                string[] inTemplateColorImgPathList = config.inTemplateColorImgPathList;
                int[] inTemplateColorImgPrintCountList = config.inTemplateColorImgPrintCountList;
                Rect[] rectList = config.rectList;
                int num2 = ((inTemplateColorImgPathList != null) ? inTemplateColorImgPathList.Length : 0);
                int num3 = num2;
                int num4 = ((inTemplateColorImgPrintCountList != null) ? inTemplateColorImgPrintCountList.Length : 0);
                int num5 = ((rectList != null) ? rectList.Length : 0);
                if (num2 > 0 && num4 > 0)
                {
                    if (num2 != num4)
                    {
                        int num6 = num4;
                        int num7 = num2;
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat("inTemplateColorImgPathList size " + num7, " differs from inTemplateColorImgPrintCountList size "), num6.ToString()));
                        config.outLogInfo = text;
                        return -12001;
                    }

                    if (num5 > 0 && num5 != num2)
                    {
                        int num8 = num2;
                        int num9 = num5;
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat("rectList size " + num9, " differs from inTemplateColorImgPathList size "), num8.ToString()));
                        config.outLogInfo = text;
                        return -12001;
                    }

                    *(long*)(&obj) = 0L;
                    System.Runtime.CompilerServices.Unsafe.As<vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj, 8)) = 0L;
                    System.Runtime.CompilerServices.Unsafe.As<vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj, 16)) = 0L;
                    try
                    {
                        *(long*)(&obj2) = 0L;
                        System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj2, 8)) = 0L;
                        System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj2, 16)) = 0L;
                        try
                        {
                            ulong newcapacity = (ulong)num2;
                            global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002Ereserve(&obj, newcapacity);
                            global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002Ereserve(&obj2, newcapacity);
                            int num10 = 0;
                            if (0 < num2)
                            {
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                                while (true)
                                {
                                    string text2 = inTemplateColorImgPathList[num10];
                                    int num11 = inTemplateColorImgPrintCountList[num10];
                                    string text3 = ((!(text2 == null)) ? text2 : string.Empty);
                                    int num12 = num10;
                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat("inTemplateColorImgPathList[" + num12, "] = "), text3));
                                    int num13 = num11;
                                    int num14 = num10;
                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat("inTemplateColorImgPrintCountList[" + num14, "] = "), num13.ToString()));
                                    if (num11 < 0)
                                    {
                                        break;
                                    }

                                    if (num11 > 0 && (text2 == null || string.IsNullOrWhiteSpace(text2)))
                                    {
                                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "inTemplateColorImgPathList contains an empty path for a non-zero print count");
                                        config.outLogInfo = text;
                                        goto IL_03c2;
                                    }

                                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* _003C_Val_0_003E;
                                    if (text2 == null)
                                    {
                                        global::_003CModule_003E.std_002E_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002E_007Bctor_007D((_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E*)(&obj3));
                                        try
                                        {
                                            System.Runtime.CompilerServices.Unsafe.As<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj3, 16)) = 0L;
                                            System.Runtime.CompilerServices.Unsafe.As<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj3, 24)) = 15L;
                                            *(sbyte*)(&obj3) = 0;
                                        }
                                        catch
                                        {
                                            //try-fault
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                                            throw;
                                        }

                                        _003C_Val_0_003E = &obj3;
                                        try
                                        {
                                            num |= 1;
                                        }
                                        catch
                                        {
                                            //try-fault
                                            if ((num & 1) != 0)
                                            {
                                                num &= 0xFFFFFFFEu;
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                                            }

                                            throw;
                                        }
                                    }
                                    else
                                    {
                                        _003C_Val_0_003E = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj4, text2);
                                        try
                                        {
                                            try
                                            {
                                                num |= 2;
                                            }
                                            catch
                                            {
                                                //try-fault
                                                if ((num & 2) != 0)
                                                {
                                                    num &= 0xFFFFFFFDu;
                                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                                                }

                                                throw;
                                            }
                                        }
                                        catch
                                        {
                                            //try-fault
                                            if ((num & 1) != 0)
                                            {
                                                num &= 0xFFFFFFFEu;
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                                            }

                                            throw;
                                        }
                                    }

                                    try
                                    {
                                        try
                                        {
                                            global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002Eemplace_back_003Cclass_0020std_003A_003Abasic_string_003Cchar_002Cstruct_0020std_003A_003Achar_traits_003Cchar_003E_002Cclass_0020std_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E(&obj, _003C_Val_0_003E);
                                        }
                                        catch
                                        {
                                            //try-fault
                                            if ((num & 2) != 0)
                                            {
                                                num &= 0xFFFFFFFDu;
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                                            }

                                            throw;
                                        }

                                        if ((num & 2) != 0)
                                        {
                                            num &= 0xFFFFFFFDu;
                                            try
                                            {
                                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                                            }
                                            catch
                                            {
                                                //try-fault
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                                                throw;
                                            }
                                        }
                                    }
                                    catch
                                    {
                                        //try-fault
                                        if ((num & 1) != 0)
                                        {
                                            num &= 0xFFFFFFFEu;
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                                        }

                                        throw;
                                    }

                                    if ((num & 1) != 0)
                                    {
                                        num &= 0xFFFFFFFEu;
                                        try
                                        {
                                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                                        }
                                        catch
                                        {
                                            //try-fault
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                                            throw;
                                        }
                                    }

                                    global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002Eemplace_back_003Cint_0020const_0020_0026_003E(&obj2, &num11);
                                    num10++;
                                    if (num10 < num2)
                                    {
                                        continue;
                                    }

                                    goto end_IL_018f;
                                }

                                goto IL_03e7;
                            }

                        end_IL_018f:;
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                            throw;
                        }

                        goto end_IL_017b;
                    IL_03c2:
                        global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_Tidy(&obj2);
                        goto IL_03d9;
                    end_IL_017b:;
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    int num24;
                    try
                    {
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out vector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E obj5);
                            *(long*)(&obj5) = 0L;
                            System.Runtime.CompilerServices.Unsafe.As<vector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj5, 8)) = 0L;
                            System.Runtime.CompilerServices.Unsafe.As<vector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj5, 16)) = 0L;
                            try
                            {
                                global::_003CModule_003E.std_002Evector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E_002Ereserve(&obj5, (ulong)num5);
                                int num15 = 0;
                                string text4;
                                if (0 < num5)
                                {
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out Rect__003Cint_003E rect__003Cint_003E);
                                    do
                                    {
                                        Rect rect = rectList[num15];
                                        int height = rect.Height;
                                        int num16 = height;
                                        int width = rect.Width;
                                        int num17 = width;
                                        int y = rect.Y;
                                        int num18 = y;
                                        int x = rect.X;
                                        int num19 = x;
                                        int num20 = num15;
                                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat(string.Concat(string.Concat(string.Concat(string.Concat(string.Concat(string.Concat(string.Concat("rectList[" + num20, "] = ("), num19.ToString()), ","), num18.ToString()), ","), num17.ToString()), ","), num16.ToString()), ")"));
                                        int num21 = height;
                                        int num22 = width;
                                        int num23 = y;
                                        *(int*)(&rect__003Cint_003E) = x;
                                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 4)) = num23;
                                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 8)) = num22;
                                        System.Runtime.CompilerServices.Unsafe.As<Rect__003Cint_003E, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref rect__003Cint_003E, 12)) = num21;
                                        global::_003CModule_003E.std_002Evector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E_002Epush_back(&obj5, &rect__003Cint_003E);
                                        num15++;
                                    }
                                    while (num15 < num5);
                                    if (num5 > 0)
                                    {
                                        text4 = "region";
                                        goto IL_056e;
                                    }
                                }

                                text4 = "count";
                                goto IL_056e;
                            IL_056e:
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "mode = " + text4);
                                bool isAutoCrop = config.isAutoCrop;
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "isAutoCrop = " + isAutoCrop);
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj6);
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj6, config.inMatchResultXMLFilePath);
                                try
                                {
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj7);
                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj7, config.inScanCropScaleJSONFilePath);
                                    try
                                    {
                                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj8);
                                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj8, config.outTiffFilePath);
                                        try
                                        {
                                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj9);
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj9, config.outPreviewImgPath);
                                            try
                                            {
                                                IntPtr data = inScanImg_Gray.Data;
                                                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                                                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat, inScanImg_Gray.Rows, inScanImg_Gray.Cols, 0, data.ToPointer(), (ulong)inScanImg_Gray.Step());
                                                try
                                                {
                                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj10);
                                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj10, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                                                    try
                                                    {
                                                        System.Runtime.CompilerServices.Unsafe.SkipInit(out vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E obj11);
                                                        *(long*)(&obj11) = 0L;
                                                        System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj11, 8)) = 0L;
                                                        System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj11, 16)) = 0L;
                                                        try
                                                        {
                                                            num24 = 0;
                                                            try
                                                            {
                                                                num24 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EWriteTiffExNativeBridge(&mat, &obj, &obj2, &obj5, &obj6, &obj7, config.inDpiX, config.inDpiY, config.isAutoCrop, &obj8, &obj9, &obj11, &obj10, config.needDebugImg);
                                                            }
                                                            finally
                                                            {
                                                                GC.KeepAlive(inScanImg_Gray);
                                                                GC.KeepAlive(inTemplateColorImgPathList);
                                                                GC.KeepAlive(inTemplateColorImgPrintCountList);
                                                                GC.KeepAlive(rectList);
                                                                GC.KeepAlive(config);
                                                            }

                                                            string text5 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj10);
                                                            text += text5;
                                                            if (num24 == 0 && *(long*)(&obj11) != System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj11, 8)))
                                                            {
                                                                printResultStruct.inTemplateColorImgPathList = new string[num3];
                                                                printResultStruct.inTemplateColorImgPrintCountList = new int[num3];
                                                                int num25 = 0;
                                                                long num26 = 0L;
                                                                long num27 = num3;
                                                                if (0 < num27)
                                                                {
                                                                    do
                                                                    {
                                                                        string text6 = ((!(inTemplateColorImgPathList[num25] == null)) ? inTemplateColorImgPathList[num25] : string.Empty);
                                                                        printResultStruct.inTemplateColorImgPathList[num25] = text6;
                                                                        int num28 = (((int)(System.Runtime.CompilerServices.Unsafe.As<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref obj11, 8)) - *(long*)(&obj11) >> 2) != num3) ? inTemplateColorImgPrintCountList[num25] : (*(int*)(num26 * 4 + *(long*)(&obj11))));
                                                                        printResultStruct.inTemplateColorImgPrintCountList[num25] = num28;
                                                                        num25++;
                                                                        num26++;
                                                                    }
                                                                    while (num26 < num27);
                                                                }
                                                            }
                                                            else
                                                            {
                                                                printResultStruct.inTemplateColorImgPathList = new string[0];
                                                                printResultStruct.inTemplateColorImgPrintCountList = new int[0];
                                                                if (num24 != 0)
                                                                {
                                                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "Failed; result lists are empty");
                                                                }
                                                                else
                                                                {
                                                                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "No target in output; result lists are empty");
                                                                }
                                                            }

                                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "CoreProcess_WriteTiffFile Config Exit");
                                                            config.outLogInfo = text;
                                                        }
                                                        catch
                                                        {
                                                            //try-fault
                                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_007Bdtor_007D), &obj11);
                                                            throw;
                                                        }

                                                        global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_Tidy(&obj11);
                                                    }
                                                    catch
                                                    {
                                                        //try-fault
                                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj10);
                                                        throw;
                                                    }

                                                    try
                                                    {
                                                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj10);
                                                    }
                                                    catch
                                                    {
                                                        //try-fault
                                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj10);
                                                        throw;
                                                    }
                                                }
                                                catch
                                                {
                                                    //try-fault
                                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                                                    throw;
                                                }

                                                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
                                            }
                                            catch
                                            {
                                                //try-fault
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj9);
                                                throw;
                                            }

                                            try
                                            {
                                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj9);
                                            }
                                            catch
                                            {
                                                //try-fault
                                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj9);
                                                throw;
                                            }
                                        }
                                        catch
                                        {
                                            //try-fault
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj8);
                                            throw;
                                        }

                                        try
                                        {
                                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj8);
                                        }
                                        catch
                                        {
                                            //try-fault
                                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj8);
                                            throw;
                                        }
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj7);
                                        throw;
                                    }

                                    try
                                    {
                                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj7);
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj7);
                                        throw;
                                    }
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj6);
                                    throw;
                                }

                                try
                                {
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj6);
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj6);
                                    throw;
                                }
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }

                            global::_003CModule_003E.std_002Evector_003Ccv_003A_003ARect__003Cint_003E_002Cstd_003A_003Aallocator_003Ccv_003A_003ARect__003Cint_003E_0020_003E_0020_003E_002E_Tidy(&obj5);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                            throw;
                        }

                        global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_Tidy(&obj2);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_Tidy(&obj);
                    return num24;
                }

                int num29 = num4;
                int num30 = num2;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, string.Concat(string.Concat(string.Concat("inTemplateColorImgPathList and inTemplateColorImgPrintCountList must not be empty (paths=" + num30, ", counts="), num29.ToString()), ")"));
                config.outLogInfo = text;
                return -12001;
            }
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "inScanImg_Gray must be a nonempty CV_8UC1 image");
        config.outLogInfo = text;
        return -10001;
    IL_03e7:
        try
        {
            try
            {
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref text, "inTemplateColorImgPrintCountList contains a negative count");
                config.outLogInfo = text;
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                throw;
            }

            global::_003CModule_003E.std_002Evector_003Cint_002Cstd_003A_003Aallocator_003Cint_003E_0020_003E_002E_Tidy(&obj2);
        }
        catch
        {
            //try-fault
            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<vector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_007Bdtor_007D), &obj);
            throw;
        }

        global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_Tidy(&obj);
        return -12001;
    IL_03d9:
        global::_003CModule_003E.std_002Evector_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Cstd_003A_003Aallocator_003Cstd_003A_003Abasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_0020_003E_0020_003E_002E_Tidy(&obj);
        return -12001;
    }

    public unsafe static int CoreProcess_CropResizeExtendImage2(OpenCvSharp.Mat inImg_Gray, int lt_point_x, int lt_point_y, int rt_point_x, int rt_point_y, int rb_point_x, int rb_point_y, int lb_point_x, int lb_point_y, int targetWidth, int targetHeight, int leftExtend, int rightExtend, int topExtend, int bottomExtend, out OpenCvSharp.Mat outCropImgResult_Gray, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        //Discarded unreachable code: IL_0582
        //IL_000c: Expected I8, but got I
        //IL_0476: Expected I, but got I8
        //IL_042e: Expected I, but got I8
        //IL_042e: Expected I, but got I8
        //IL_043f: Expected I, but got I8
        //IL_04c3: Expected I, but got I8
        uint num = 0u;
        long num2 = (nint)stackalloc byte[global::_003CModule_003E.__CxxQueryExceptionSize()];
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CropResizeExtendImage2 Enter");
        outCropImgResult_Gray = null;
        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
        System.Runtime.CompilerServices.Unsafe.SkipInit(out int num19);
        if (inImg_Gray != null && !inImg_Gray.Empty())
        {
            IntPtr data = inImg_Gray.Data;
            MatType matType = inImg_Gray.Type();
            global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat, inImg_Gray.Rows, inImg_Gray.Cols, (int)matType, data.ToPointer(), (ulong)inImg_Gray.Step());
            try
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s = global::_003CModule_003E.std_002Eto_string(&obj, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 8)));
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.rows = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                    throw;
                }

                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s2 = global::_003CModule_003E.std_002Eto_string(&obj2, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 12)));
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.cols = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s2));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                int val = ((*(int*)(&mat) >> 3) & 0x1FF) + 1;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s3 = global::_003CModule_003E.std_002Eto_string(&obj3, val);
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.channels = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s3));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                    throw;
                }

                int num3 = lt_point_x;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "lt_point_x = " + num3);
                int num4 = lt_point_y;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "lt_point_y = " + num4);
                int num5 = rt_point_x;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rt_point_x = " + num5);
                int num6 = rt_point_y;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rt_point_y = " + num6);
                int num7 = rb_point_x;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rb_point_x = " + num7);
                int num8 = rb_point_y;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rb_point_y = " + num8);
                int num9 = lb_point_x;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "lb_point_x = " + num9);
                int num10 = lb_point_y;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "lb_point_y = " + num10);
                int num11 = targetWidth;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "targetWidth = " + num11);
                int num12 = targetHeight;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "targetHeight = " + num12);
                int num13 = leftExtend;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "leftExtend = " + num13);
                int num14 = rightExtend;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rightExtend = " + num14);
                int num15 = topExtend;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "topExtend = " + num15);
                int num16 = bottomExtend;
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "bottomExtend = " + num16);
                System.Runtime.CompilerServices.Unsafe.SkipInit(out Point__003Cfloat_003E point__003Cfloat_003E);
                *(float*)(&point__003Cfloat_003E) = lt_point_x;
                System.Runtime.CompilerServices.Unsafe.As<Point__003Cfloat_003E, float>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref point__003Cfloat_003E, 4)) = lt_point_y;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out Point__003Cfloat_003E point__003Cfloat_003E2);
                *(float*)(&point__003Cfloat_003E2) = rt_point_x;
                System.Runtime.CompilerServices.Unsafe.As<Point__003Cfloat_003E, float>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref point__003Cfloat_003E2, 4)) = rt_point_y;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out Point__003Cfloat_003E point__003Cfloat_003E3);
                *(float*)(&point__003Cfloat_003E3) = rb_point_x;
                System.Runtime.CompilerServices.Unsafe.As<Point__003Cfloat_003E, float>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref point__003Cfloat_003E3, 4)) = rb_point_y;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out Point__003Cfloat_003E point__003Cfloat_003E4);
                *(float*)(&point__003Cfloat_003E4) = lb_point_x;
                System.Runtime.CompilerServices.Unsafe.As<Point__003Cfloat_003E, float>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref point__003Cfloat_003E4, 4)) = lb_point_y;
                long num17 = (long)targetWidth + (long)leftExtend + rightExtend;
                long num18 = (long)targetHeight + (long)topExtend + bottomExtend;
                if (targetWidth > 0 && targetHeight > 0 && leftExtend >= 0 && rightExtend >= 0 && topExtend >= 0 && bottomExtend >= 0 && num17 <= int.MaxValue && num18 <= int.MaxValue)
                {
                    MatType matType2 = 0;
                    if (!(inImg_Gray.Type() != matType2))
                    {
                        MatType type = 0;
                        OpenCvSharp.Mat mat2 = new OpenCvSharp.Mat((int)num18, (int)num17, type);
                        IntPtr data2 = mat2.Data;
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat3);
                        global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat3, mat2.Rows, mat2.Cols, 0, data2.ToPointer(), (ulong)mat2.Step());
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj4, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                            try
                            {
                                try
                                {
                                    num19 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECropQuadNativeBridge(&mat, &point__003Cfloat_003E, &point__003Cfloat_003E2, &point__003Cfloat_003E3, &point__003Cfloat_003E4, targetWidth, targetHeight, leftExtend, rightExtend, topExtend, bottomExtend, &mat3, &obj4, needDebugImg);
                                }
                                catch when (((Func<bool>)delegate
                                {
                                    // Could not convert BlockContainer to single expression
                                    uint exceptionCode = (uint)Marshal.GetExceptionCode();
                                    return (byte)global::_003CModule_003E.__CxxExceptionFilter((void*)Marshal.GetExceptionPointers(), null, 0, null) != 0;
                                }).Invoke())
                                {
                                    uint num20 = 0u;
                                    global::_003CModule_003E.__CxxRegisterExceptionObject((void*)Marshal.GetExceptionPointers(), (void*)num2);
                                    try
                                    {
                                        try
                                        {
                                            OpenCvSharp.Mat mat4 = mat2;
                                            ((IDisposable)mat2)?.Dispose();
                                            global::_003CModule_003E._CxxThrowException(null, null);
                                            goto end_IL_0440;
                                        }
                                        catch when (((Func<bool>)delegate
                                        {
                                            // Could not convert BlockContainer to single expression
                                            num20 = (uint)global::_003CModule_003E.__CxxDetectRethrow((void*)Marshal.GetExceptionPointers());
                                            return (byte)num20 != 0;
                                        }).Invoke())
                                        {
                                        }

                                        if (num20 != 0)
                                        {
                                            throw;
                                        }

                                    end_IL_0440:;
                                    }
                                    finally
                                    {
                                        global::_003CModule_003E.__CxxUnregisterExceptionObject((void*)num2, (int)num20);
                                    }
                                }
                                finally
                                {
                                    GC.KeepAlive(inImg_Gray);
                                    GC.KeepAlive(mat2);
                                }

                                if (num19 == 0)
                                {
                                    if (!global::_003CModule_003E.cv_002EMat_002Eempty(&mat3) && (*(int*)(&mat3) & 0xFFF) == 0)
                                    {
                                        IntPtr data3 = mat2.Data;
                                        if (System.Runtime.CompilerServices.Unsafe.As<cv.Mat, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat3, 16)) == (nint)data3.ToPointer())
                                        {
                                            outCropImgResult_Gray = mat2;
                                            goto IL_04f6;
                                        }
                                    }

                                    sbyte* ptr = (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_0DL_0040BJHFPBGP_0040Crop_003F5result_003F5must_003F5be_003F5CV_8UC1_003F5in_003F5_0040);
                                    do
                                    {
                                        ptr = (sbyte*)((ulong)(nint)ptr + 1uL);
                                    }
                                    while (*ptr != 0);
                                    long count = (ref *(_003F*)ptr) - (ref System.Runtime.CompilerServices.Unsafe.As<_0024ArrayType_0024_0024_0024BY0DL_0040_0024_0024CBD, _003F>(ref global::_003CModule_003E._003F_003F_C_0040_0DL_0040BJHFPBGP_0040Crop_003F5result_003F5must_003F5be_003F5CV_8UC1_003F5in_003F5_0040));
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002Eappend(&obj4, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_0DL_0040BJHFPBGP_0040Crop_003F5result_003F5must_003F5be_003F5CV_8UC1_003F5in_003F5_0040), (ulong)count);
                                    num19 = -10003;
                                }

                                ((IDisposable)mat2)?.Dispose();
                                goto IL_04f6;
                            IL_04f6:
                                string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj4);
                                outLogInfo += text;
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CropResizeExtendImage Exit");
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat3);
                            throw;
                        }

                        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat3);
                        goto IL_0566;
                    }
                }
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                throw;
            }

            global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
            return -10001;
        }

        return -10001;
    IL_0566:
        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
        return num19;
    }

    public static int CoreProcess_CropResizeExtendImage3(OpenCvSharp.Mat inImg_Gray, int lt_point_x, int lt_point_y, int rt_point_x, int rt_point_y, int rb_point_x, int rb_point_y, int lb_point_x, int lb_point_y, int targetWidth, int targetHeight, int xDpi, int yDpi, int leftExtend_mm, int rightExtend_mm, int topExtend_mm, int bottomExtend_mm, out OpenCvSharp.Mat outCropImgResult_Gray, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CropResizeExtendImage3 Enter");
        outCropImgResult_Gray = null;
        int num = xDpi;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "xDpi = " + num);
        int num2 = yDpi;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "yDpi = " + num2);
        int num3 = leftExtend_mm;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "leftExtend_mm = " + num3);
        int num4 = rightExtend_mm;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rightExtend_mm = " + num4);
        int num5 = topExtend_mm;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "topExtend_mm = " + num5);
        int num6 = bottomExtend_mm;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "bottomExtend_mm = " + num6);
        if (xDpi > 0 && yDpi > 0)
        {
            if (leftExtend_mm >= 0)
            {
                double num7 = xDpi;
                double num8 = (double)leftExtend_mm * num7 / 25.4;
                if (!(num8 > 2147483647.0))
                {
                    int num9 = (int)num8;
                    if (rightExtend_mm >= 0)
                    {
                        double num10 = (double)rightExtend_mm * num7 / 25.4;
                        if (!(num10 > 2147483647.0))
                        {
                            int num11 = (int)num10;
                            if (topExtend_mm >= 0)
                            {
                                double num12 = yDpi;
                                double num13 = (double)topExtend_mm * num12 / 25.4;
                                if (!(num13 > 2147483647.0))
                                {
                                    int num14 = (int)num13;
                                    if (bottomExtend_mm >= 0)
                                    {
                                        double num15 = (double)bottomExtend_mm * num12 / 25.4;
                                        if (!(num15 > 2147483647.0))
                                        {
                                            int num16 = (int)num15;
                                            int num17 = num9;
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "leftExtend = " + num17);
                                            int num18 = num11;
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rightExtend = " + num18);
                                            int num19 = num14;
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "topExtend = " + num19);
                                            int num20 = num16;
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "bottomExtend = " + num20);
                                            int result = CoreProcess_CropResizeExtendImage2(inImg_Gray, lt_point_x, lt_point_y, rt_point_x, rt_point_y, rb_point_x, rb_point_y, lb_point_x, lb_point_y, targetWidth, targetHeight, num9, num11, num14, num16, out outCropImgResult_Gray, out outLogInfo, needDebugImg);
                                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CropResizeExtendImage3 Exit");
                                            return result;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "Extend values must be non-negative and fit in pixels");
            return -10001;
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "xDpi and yDpi must be positive");
        return -10001;
    }

    public unsafe static int CoreProcess_ImgProcess_Calibration(OpenCvSharp.Mat inImg_Gray, OpenCvSharp.Mat inStandardImg_Gray, out OpenCvSharp.Mat outCropImgResult_Gray, string outCalibrationJsonPath, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        //Discarded unreachable code: IL_046b
        //IL_000b: Expected I8, but got I
        //IL_034f: Expected I, but got I8
        //IL_0309: Expected I, but got I8
        //IL_0309: Expected I, but got I8
        //IL_0319: Expected I, but got I8
        uint num = 0u;
        long num2 = (nint)stackalloc byte[global::_003CModule_003E.__CxxQueryExceptionSize()];
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ImgProcess_Calibration Enter");
        outCropImgResult_Gray = null;
        if (inImg_Gray != null && inStandardImg_Gray != null && !inImg_Gray.Empty() && !inStandardImg_Gray.Empty())
        {
            MatType matType = 0;
            if (!(inImg_Gray.Type() != matType))
            {
                MatType matType2 = 0;
                if (!(inStandardImg_Gray.Type() != matType2))
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EBorrowReadOnlyMat(&mat, inImg_Gray);
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out int num3);
                    try
                    {
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                        basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s = global::_003CModule_003E.std_002Eto_string(&obj, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 8)));
                        try
                        {
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.rows = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s));
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                            throw;
                        }

                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                        basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s2 = global::_003CModule_003E.std_002Eto_string(&obj2, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 12)));
                        try
                        {
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.cols = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s2));
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                            throw;
                        }

                        int val = ((*(int*)(&mat) >> 3) & 0x1FF) + 1;
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                        basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s3 = global::_003CModule_003E.std_002Eto_string(&obj3, val);
                        try
                        {
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.channels = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s3));
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                            throw;
                        }

                        try
                        {
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                            throw;
                        }

                        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat2);
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EBorrowReadOnlyMat(&mat2, inStandardImg_Gray);
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                            basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s4 = global::_003CModule_003E.std_002Eto_string(&obj4, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat2, 8)));
                            try
                            {
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInStandardImg.rows = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s4));
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                                throw;
                            }

                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj5);
                            basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s5 = global::_003CModule_003E.std_002Eto_string(&obj5, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat2, 12)));
                            try
                            {
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInStandardImg.cols = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s5));
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj5);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }

                            int val2 = ((*(int*)(&mat2) >> 3) & 0x1FF) + 1;
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj6);
                            basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s6 = global::_003CModule_003E.std_002Eto_string(&obj6, val2);
                            try
                            {
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInStandardImg.channels = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s6));
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj6);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj6);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj6);
                                throw;
                            }

                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "outCalibrationJsonPath = " + outCalibrationJsonPath);
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj7);
                            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj7, outCalibrationJsonPath);
                            try
                            {
                                MatType type = 0;
                                OpenCvSharp.Mat mat3 = new OpenCvSharp.Mat(inStandardImg_Gray.Rows, inStandardImg_Gray.Cols, type);
                                IntPtr data = mat3.Data;
                                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat4);
                                global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat4, mat3.Rows, mat3.Cols, 0, data.ToPointer(), (ulong)mat3.Step());
                                try
                                {
                                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj8);
                                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj8, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                                    try
                                    {
                                        try
                                        {
                                            num3 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECalibrationNativeBridge(&mat, &mat2, &mat4, &obj7, &obj8, needDebugImg);
                                        }
                                        catch when (((Func<bool>)delegate
                                        {
                                            // Could not convert BlockContainer to single expression
                                            uint exceptionCode = (uint)Marshal.GetExceptionCode();
                                            return (byte)global::_003CModule_003E.__CxxExceptionFilter((void*)Marshal.GetExceptionPointers(), null, 0, null) != 0;
                                        }).Invoke())
                                        {
                                            uint num4 = 0u;
                                            global::_003CModule_003E.__CxxRegisterExceptionObject((void*)Marshal.GetExceptionPointers(), (void*)num2);
                                            try
                                            {
                                                try
                                                {
                                                    OpenCvSharp.Mat mat5 = mat3;
                                                    ((IDisposable)mat3)?.Dispose();
                                                    global::_003CModule_003E._CxxThrowException(null, null);
                                                    goto end_IL_031a;
                                                }
                                                catch when (((Func<bool>)delegate
                                                {
                                                    // Could not convert BlockContainer to single expression
                                                    num4 = (uint)global::_003CModule_003E.__CxxDetectRethrow((void*)Marshal.GetExceptionPointers());
                                                    return (byte)num4 != 0;
                                                }).Invoke())
                                                {
                                                }

                                                if (num4 != 0)
                                                {
                                                    throw;
                                                }

                                            end_IL_031a:;
                                            }
                                            finally
                                            {
                                                global::_003CModule_003E.__CxxUnregisterExceptionObject((void*)num2, (int)num4);
                                            }
                                        }
                                        finally
                                        {
                                            GC.KeepAlive(inImg_Gray);
                                            GC.KeepAlive(inStandardImg_Gray);
                                            GC.KeepAlive(mat3);
                                        }

                                        if (num3 == 0)
                                        {
                                            if (!global::_003CModule_003E.cv_002EMat_002Eempty(&mat4) && (*(int*)(&mat4) & 0xFFF) == 0)
                                            {
                                                IntPtr data2 = mat3.Data;
                                                if (System.Runtime.CompilerServices.Unsafe.As<cv.Mat, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat4, 16)) == (nint)data2.ToPointer())
                                                {
                                                    outCropImgResult_Gray = mat3;
                                                    goto IL_03ad;
                                                }
                                            }

                                            num3 = -10003;
                                        }

                                        ((IDisposable)mat3)?.Dispose();
                                        goto IL_03ad;
                                    IL_03ad:
                                        string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj8);
                                        outLogInfo += text;
                                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ImgProcess_Calibration Exit");
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj8);
                                        throw;
                                    }

                                    try
                                    {
                                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj8);
                                    }
                                    catch
                                    {
                                        //try-fault
                                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj8);
                                        throw;
                                    }
                                }
                                catch
                                {
                                    //try-fault
                                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat4);
                                    throw;
                                }

                                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat4);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj7);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj7);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj7);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat2);
                            throw;
                        }

                        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat2);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                        throw;
                    }

                    global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
                    return num3;
                }
            }
        }

        return -10001;
    }

    public unsafe static int CoreProcess_ImgProcess_Correct(OpenCvSharp.Mat inImg_Gray, string inCalibrationJsonPath, out OpenCvSharp.Mat outCorrectedImg_Gray, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        //Discarded unreachable code: IL_031a
        //IL_000b: Expected I8, but got I
        //IL_021d: Expected I, but got I8
        //IL_01d7: Expected I, but got I8
        //IL_01d7: Expected I, but got I8
        //IL_01e7: Expected I, but got I8
        uint num = 0u;
        long num2 = (nint)stackalloc byte[global::_003CModule_003E.__CxxQueryExceptionSize()];
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ImgProcess_Correct Enter");
        outCorrectedImg_Gray = null;
        if (inImg_Gray != null && !inImg_Gray.Empty())
        {
            MatType matType = 0;
            if (!(inImg_Gray.Type() != matType))
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EBorrowReadOnlyMat(&mat, inImg_Gray);
                System.Runtime.CompilerServices.Unsafe.SkipInit(out int num3);
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s = global::_003CModule_003E.std_002Eto_string(&obj, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 8)));
                    try
                    {
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.rows = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s));
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                        throw;
                    }

                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s2 = global::_003CModule_003E.std_002Eto_string(&obj2, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 12)));
                    try
                    {
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.cols = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s2));
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                        throw;
                    }

                    int val = ((*(int*)(&mat) >> 3) & 0x1FF) + 1;
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                    basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s3 = global::_003CModule_003E.std_002Eto_string(&obj3, val);
                    try
                    {
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.channels = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s3));
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                        throw;
                    }

                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "inCalibrationJsonPath = " + inCalibrationJsonPath);
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj4, inCalibrationJsonPath);
                    try
                    {
                        MatType type = 0;
                        OpenCvSharp.Mat mat2 = new OpenCvSharp.Mat(inImg_Gray.Rows, inImg_Gray.Cols, type);
                        IntPtr data = mat2.Data;
                        System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat3);
                        global::_003CModule_003E.cv_002EMat_002E_007Bctor_007D(&mat3, mat2.Rows, mat2.Cols, 0, data.ToPointer(), (ulong)mat2.Step());
                        try
                        {
                            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj5);
                            global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj5, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                            try
                            {
                                try
                                {
                                    num3 = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECorrectNativeBridge(&mat, &obj4, &mat3, &obj5, needDebugImg);
                                }
                                catch when (((Func<bool>)delegate
                                {
                                    // Could not convert BlockContainer to single expression
                                    uint exceptionCode = (uint)Marshal.GetExceptionCode();
                                    return (byte)global::_003CModule_003E.__CxxExceptionFilter((void*)Marshal.GetExceptionPointers(), null, 0, null) != 0;
                                }).Invoke())
                                {
                                    uint num4 = 0u;
                                    global::_003CModule_003E.__CxxRegisterExceptionObject((void*)Marshal.GetExceptionPointers(), (void*)num2);
                                    try
                                    {
                                        try
                                        {
                                            OpenCvSharp.Mat mat4 = mat2;
                                            ((IDisposable)mat2)?.Dispose();
                                            global::_003CModule_003E._CxxThrowException(null, null);
                                            goto end_IL_01e8;
                                        }
                                        catch when (((Func<bool>)delegate
                                        {
                                            // Could not convert BlockContainer to single expression
                                            num4 = (uint)global::_003CModule_003E.__CxxDetectRethrow((void*)Marshal.GetExceptionPointers());
                                            return (byte)num4 != 0;
                                        }).Invoke())
                                        {
                                        }

                                        if (num4 != 0)
                                        {
                                            throw;
                                        }

                                    end_IL_01e8:;
                                    }
                                    finally
                                    {
                                        global::_003CModule_003E.__CxxUnregisterExceptionObject((void*)num2, (int)num4);
                                    }
                                }
                                finally
                                {
                                    GC.KeepAlive(inImg_Gray);
                                    GC.KeepAlive(mat2);
                                }

                                if (num3 == 0)
                                {
                                    if (!global::_003CModule_003E.cv_002EMat_002Eempty(&mat3) && (*(int*)(&mat3) & 0xFFF) == 0)
                                    {
                                        IntPtr data2 = mat2.Data;
                                        if (System.Runtime.CompilerServices.Unsafe.As<cv.Mat, long>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat3, 16)) == (nint)data2.ToPointer())
                                        {
                                            outCorrectedImg_Gray = mat2;
                                            goto IL_0275;
                                        }
                                    }

                                    num3 = -10003;
                                }

                                ((IDisposable)mat2)?.Dispose();
                                goto IL_0275;
                            IL_0275:
                                string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj5);
                                outLogInfo += text;
                                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_ImgProcess_Correct Exit");
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }

                            try
                            {
                                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj5);
                            }
                            catch
                            {
                                //try-fault
                                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj5);
                                throw;
                            }
                        }
                        catch
                        {
                            //try-fault
                            global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat3);
                            throw;
                        }

                        global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat3);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                    throw;
                }

                global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
                return num3;
            }
        }

        return -10001;
    }

    public unsafe static int CoreProcess_Mat2TiffFile(OpenCvSharp.Mat inImg, int inDpiX, int inDpiY, string outTiffFilePath, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        uint num = 0u;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_Mat2TiffFile Enter");
        if (inImg != null && !inImg.Empty())
        {
            MatType matType = 0;
            if (inImg.Type() != matType)
            {
                MatType matType2 = 16;
                if (inImg.Type() != matType2)
                {
                    goto IL_0217;
                }
            }

            System.Runtime.CompilerServices.Unsafe.SkipInit(out cv.Mat mat);
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EBorrowReadOnlyMat(&mat, inImg);
            int result;
            try
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s = global::_003CModule_003E.std_002Eto_string(&obj, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 8)));
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.rows = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                    throw;
                }

                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s2 = global::_003CModule_003E.std_002Eto_string(&obj2, System.Runtime.CompilerServices.Unsafe.As<cv.Mat, int>(ref System.Runtime.CompilerServices.Unsafe.AddByteOffset(ref mat, 12)));
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.cols = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s2));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                int val = ((*(int*)(&mat) >> 3) & 0x1FF) + 1;
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj3);
                basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E* s3 = global::_003CModule_003E.std_002Eto_string(&obj3, val);
                try
                {
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "nativeInImg.channels = " + global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(s3));
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj3);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj3);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj3);
                    throw;
                }

                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "outTiffFilePath = " + outTiffFilePath);
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj4);
                global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj4, outTiffFilePath);
                try
                {
                    System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj5);
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj5, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                    try
                    {
                        try
                        {
                            result = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EMat2TiffNativeBridge(&mat, &obj4, inDpiX, inDpiY, &obj5, needDebugImg);
                        }
                        finally
                        {
                            GC.KeepAlive(inImg);
                        }

                        string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj5);
                        outLogInfo += text;
                        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_Mat2TiffFile Exit");
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj5);
                        throw;
                    }

                    try
                    {
                        global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj5);
                    }
                    catch
                    {
                        //try-fault
                        global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj5);
                        throw;
                    }
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj4);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj4);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj4);
                    throw;
                }
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<cv.Mat*, void>)(&global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D), &mat);
                throw;
            }

            global::_003CModule_003E.cv_002EMat_002E_007Bdtor_007D(&mat);
            return result;
        }

        goto IL_0217;
    IL_0217:
        return -10001;
    }

    public unsafe static int CoreProcess_CreateCalibrationTiff(int width_mm, int height_mm, int cell_width_mm, int cell_height_mm, int xDpi, int yDpi, int cellIndexRecord_IntervalNum, int leftReserve_mm, int rightReserve_mm, int topReserve_mm, int bottomReserve_mm, string outTiffFilePath, out string outLogInfo, [MarshalAs(UnmanagedType.U1)] bool needDebugImg)
    {
        uint num = 0u;
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CreateCalibrationTiff Enter");
        if (!(outTiffFilePath == null) && !string.IsNullOrWhiteSpace(outTiffFilePath))
        {
            int num2 = width_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "width_mm = " + num2);
            int num3 = height_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "height_mm = " + num3);
            int num4 = cell_width_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "cell_width_mm = " + num4);
            int num5 = cell_height_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "cell_height_mm = " + num5);
            int num6 = xDpi;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "xDpi = " + num6);
            int num7 = yDpi;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "yDpi = " + num7);
            int num8 = cellIndexRecord_IntervalNum;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "cellIndexRecord_IntervalNum = " + num8);
            int num9 = leftReserve_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "leftReserve_mm = " + num9);
            int num10 = rightReserve_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "rightReserve_mm = " + num10);
            int num11 = topReserve_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "topReserve_mm = " + num11);
            int num12 = bottomReserve_mm;
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "bottomReserve_mm = " + num12);
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "outTiffFilePath = " + outTiffFilePath);
            System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj);
            global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EManagedToUtf8(&obj, outTiffFilePath);
            int result;
            try
            {
                System.Runtime.CompilerServices.Unsafe.SkipInit(out basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E obj2);
                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bctor_007D(&obj2, (sbyte*)System.Runtime.CompilerServices.Unsafe.AsPointer(ref global::_003CModule_003E._003F_003F_C_0040_00CNPNBAHC_0040_0040));
                try
                {
                    result = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ECreateCalibrationTiffNativeBridge(width_mm, height_mm, cell_width_mm, cell_height_mm, xDpi, yDpi, cellIndexRecord_IntervalNum, leftReserve_mm, rightReserve_mm, topReserve_mm, bottomReserve_mm, &obj, &obj2, needDebugImg);
                    string text = global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002EUtf8ToManaged(&obj2);
                    outLogInfo += text;
                    global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CreateCalibrationTiff Exit");
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }

                try
                {
                    global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj2);
                }
                catch
                {
                    //try-fault
                    global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj2);
                    throw;
                }
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<basic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E*, void>)(&global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_007Bdtor_007D), &obj);
                throw;
            }

            try
            {
                global::_003CModule_003E.std_002Ebasic_string_003Cchar_002Cstd_003A_003Achar_traits_003Cchar_003E_002Cstd_003A_003Aallocator_003Cchar_003E_0020_003E_002E_Tidy_deallocate(&obj);
                return result;
            }
            catch
            {
                //try-fault
                global::_003CModule_003E.___CxxCallUnwindDtor((delegate*<void*, void>)(delegate*<_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E*, void>)(&global::_003CModule_003E.std_002E_Compressed_pair_003Cstd_003A_003Aallocator_003Cchar_003E_002Cstd_003A_003A_String_val_003Cstd_003A_003A_Simple_types_003Cchar_003E_0020_003E_002C1_003E_002E_007Bdtor_007D), &obj);
                throw;
            }
        }

        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "outTiffFilePath must not be empty");
        global::_003CModule_003E.UVCVCoreClassLibrary_002E_003FA0x6435ee41_002ELog(ref outLogInfo, "CoreProcess_CreateCalibrationTiff Exit");
        return -10001;
    }

    [HandleProcessCorruptedStateExceptions]
    protected virtual void Dispose([MarshalAs(UnmanagedType.U1)] bool A_0)
    {
        if (!A_0)
        {
            try
            {
            }
            finally
            {
                base.Finalize();
            }
        }
    }

    public virtual sealed void Dispose()
    {
        Dispose(A_0: true);
        GC.SuppressFinalize(this);
    }

    ~UVCVCoreProcessTool()
    {
        Dispose(A_0: false);
    }
}
#if false // 反编译日志
缓存中的 31 项
------------------
解析: "mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "mscorlib, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\mscorlib.dll"
------------------
解析: "OpenCvSharp, Version=4.0.0.0, Culture=neutral, PublicKeyToken=6adad1e807fea099"
找到单个程序集: "OpenCvSharp, Version=4.0.0.0, Culture=neutral, PublicKeyToken=6adad1e807fea099"
从以下位置加载: "C:\Users\admin\.nuget\packages\opencvsharp4\4.13.0.20260627\lib\netstandard2.0\OpenCvSharp.dll"
------------------
解析: "System.Data, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Data, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Data.dll"
------------------
解析: "System, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.dll"
------------------
解析: "System.Xml, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Xml, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Xml.dll"
------------------
解析: "netstandard, Version=2.0.0.0, Culture=neutral, PublicKeyToken=cc7b13ffcd2ddd51"
找到单个程序集: "netstandard, Version=2.0.0.0, Culture=neutral, PublicKeyToken=cc7b13ffcd2ddd51"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\Facades\netstandard.dll"
------------------
解析: "System.Core, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Core, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Core.dll"
------------------
解析: "System.Diagnostics.Tracing, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
无法按名称“System.Diagnostics.Tracing, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a”查找 
------------------
解析: "System.Drawing, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
找到单个程序集: "System.Drawing, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Drawing.dll"
------------------
解析: "System.IO.Compression, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.IO.Compression, Version=4.2.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
警告: 版本不匹配。应为: "4.0.0.0"，实际为: "4.2.0.0"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.IO.Compression.dll"
------------------
解析: "System.IO.Compression.FileSystem, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.IO.Compression.FileSystem, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.IO.Compression.FileSystem.dll"
------------------
解析: "System.ComponentModel.Composition, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
无法按名称“System.ComponentModel.Composition, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089”查找 
------------------
解析: "System.Net.Http, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
找到单个程序集: "System.Net.Http, Version=4.2.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
警告: 版本不匹配。应为: "4.0.0.0"，实际为: "4.2.0.0"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Net.Http.dll"
------------------
解析: "System.Numerics, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Numerics, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Numerics.dll"
------------------
解析: "System.Runtime.Serialization, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Runtime.Serialization, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Runtime.Serialization.dll"
------------------
解析: "System.Transactions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
无法按名称“System.Transactions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089”查找 
------------------
解析: "System.Web, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a"
无法按名称“System.Web, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a”查找 
------------------
解析: "System.Xml.Linq, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
找到单个程序集: "System.Xml.Linq, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089"
从以下位置加载: "C:\Program Files (x86)\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8.1\System.Xml.Linq.dll"
#endif
